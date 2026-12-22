/**
 * Partner panel API: theatre owners apply, manage their theatre profile and screens.
 * Every route re-checks the session in the database and the caller's membership of the
 * theatre (owner or staff). Changes need "owner".
 *
 *   POST /partner/theatres                  apply (theatre starts as "pending" until an admin approves)
 *   GET  /partner/theatres                  my theatres (with screens)
 *   GET  /partner/theatres/:id              one theatre
 *   PATCH /partner/theatres/:id             edit profile (owner)
 *   POST /partner/theatres/:id/screens      add a screen with its seat layout (owner)
 *   GET  /partner/screens/:id               a screen with its layout
 *   PUT  /partner/screens/:id               rename / change layout (owner; layout locked while shows are scheduled)
 */
import { Hono, type Context } from "hono";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { schema as s } from "@bookit/db";
import { layoutSeatIds, screenSchema, theatreProfileSchema, type PartnerTheatre } from "@bookit/shared";
import { withDb, type Db } from "../db";
import { loadSessionUser } from "../session";
import type { AppEnv } from "../types";

export const partner = new Hono<AppEnv>();
partner.use("*", withDb, async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

const uuid = /^[0-9a-f-]{36}$/i;
const slugify = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

async function requireUser(c: Context<AppEnv>) {
  return loadSessionUser(c, c.get("db"));
}

/** The caller's role in a theatre, or null if they aren't a member. */
async function memberRole(db: Db, userId: string, theatreId: string) {
  if (!uuid.test(theatreId)) return null;
  const [m] = await db
    .select({ role: s.theatreMembers.role })
    .from(s.theatreMembers)
    .where(and(eq(s.theatreMembers.theatreId, theatreId), eq(s.theatreMembers.userId, userId)))
    .limit(1);
  return m?.role ?? null;
}

async function loadTheatres(db: Db, userId: string, theatreId?: string): Promise<PartnerTheatre[]> {
  const rows = await db
    .select({
      t: s.theatres,
      role: s.theatreMembers.role,
      city: { id: s.cities.id, name: s.cities.name, slug: s.cities.slug },
    })
    .from(s.theatreMembers)
    .innerJoin(s.theatres, eq(s.theatres.id, s.theatreMembers.theatreId))
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .where(and(eq(s.theatreMembers.userId, userId), theatreId ? eq(s.theatres.id, theatreId) : undefined))
    .orderBy(asc(s.theatres.name));
  if (!rows.length) return [];
  const screens = await db
    .select({ id: s.screens.id, theatreId: s.screens.theatreId, name: s.screens.name, capacity: s.screens.capacity, isActive: s.screens.isActive })
    .from(s.screens)
    .where(inArray(s.screens.theatreId, rows.map((r) => r.t.id)))
    .orderBy(asc(s.screens.name));
  return rows.map(({ t, role, city }) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    status: t.status,
    role,
    address: t.address,
    pincode: t.pincode,
    phone: t.phone,
    gstin: t.gstin,
    convenienceFeePaise: t.convenienceFeePaise,
    city,
    screens: screens.filter((x) => x.theatreId === t.id).map(({ theatreId: _, ...x }) => x),
    createdAt: t.createdAt.toISOString(),
  }));
}

// ---------- theatres ----------
partner.post("/theatres", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const body = theatreProfileSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const db = c.get("db");
  const d = body.data;

  const [city] = await db.select().from(s.cities).where(eq(s.cities.id, d.cityId)).limit(1);
  if (!city) return c.json({ error: "invalid_body", details: [{ path: ["cityId"], message: "Choose a city" }] }, 400);

  // One open application per owner at a time keeps the approval queue clean.
  const mine = await loadTheatres(db, user.id);
  if (mine.filter((t) => t.status === "pending").length >= 3) return c.json({ error: "too_many_pending" }, 429);

  const base = slugify(`${d.name} ${city.slug}`) || "theatre";
  const taken = new Set(
    (await db.select({ slug: s.theatres.slug }).from(s.theatres)).map((r) => r.slug).filter((x) => x === base || x.startsWith(`${base}-`)),
  );
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;

  const theatreId = await db.transaction(async (tx) => {
    const [t] = await tx
      .insert(s.theatres)
      .values({ cityId: city.id, name: d.name, slug, address: d.address, pincode: d.pincode, phone: d.phone, gstin: d.gstin, status: "pending" })
      .returning({ id: s.theatres.id });
    await tx.insert(s.theatreMembers).values({ theatreId: t!.id, userId: user.id, role: "owner" });
    if (user.role === "customer") await tx.update(s.users).set({ role: "partner" }).where(eq(s.users.id, user.id));
    return t!.id;
  });
  const [theatre] = await loadTheatres(db, user.id, theatreId);
  return c.json(theatre, 201);
});

partner.get("/theatres", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  return c.json({ theatres: await loadTheatres(c.get("db"), user.id) });
});

partner.get("/theatres/:id", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const id = c.req.param("id");
  if (!uuid.test(id)) return c.json({ error: "not_found" }, 404);
  const [t] = await loadTheatres(c.get("db"), user.id, id);
  return t ? c.json(t) : c.json({ error: "not_found" }, 404);
});

partner.patch("/theatres/:id", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const id = c.req.param("id");
  const role = await memberRole(db, user.id, id);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);
  const body = theatreProfileSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const d = body.data;
  const [current] = await db.select({ cityId: s.theatres.cityId, status: s.theatres.status }).from(s.theatres).where(eq(s.theatres.id, id));
  // Moving an approved theatre to another city would strand its customers: ask support instead.
  if (current!.status !== "pending" && d.cityId !== current!.cityId) return c.json({ error: "city_locked" }, 409);
  await db
    .update(s.theatres)
    .set({ name: d.name, cityId: d.cityId, address: d.address, pincode: d.pincode, phone: d.phone, gstin: d.gstin, updatedAt: new Date() })
    .where(eq(s.theatres.id, id));
  const [t] = await loadTheatres(db, user.id, id);
  return c.json(t);
});

// ---------- screens ----------
partner.post("/theatres/:id/screens", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const theatreId = c.req.param("id");
  const role = await memberRole(db, user.id, theatreId);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);
  const body = screenSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const { name, layout } = body.data;
  const [dupe] = await db
    .select({ id: s.screens.id })
    .from(s.screens)
    .where(and(eq(s.screens.theatreId, theatreId), eq(s.screens.name, name)))
    .limit(1);
  if (dupe) return c.json({ error: "name_taken" }, 409);
  const [screen] = await db
    .insert(s.screens)
    .values({ theatreId, name, layout, capacity: layoutSeatIds(layout).length })
    .returning({ id: s.screens.id });
  return c.json({ id: screen!.id }, 201);
});

/** A screen, if the caller is a member of its theatre. */
async function loadScreen(db: Db, userId: string, screenId: string) {
  if (!uuid.test(screenId)) return null;
  const [row] = await db.select().from(s.screens).where(eq(s.screens.id, screenId)).limit(1);
  if (!row) return null;
  const role = await memberRole(db, userId, row.theatreId);
  return role ? { screen: row, role } : null;
}

/** Scheduled shows still to come on a screen: while there are any, its seats can't change. */
async function upcomingShows(db: Db, screenId: string) {
  const rows = await db
    .select({ id: s.shows.id })
    .from(s.shows)
    .where(and(eq(s.shows.screenId, screenId), eq(s.shows.status, "scheduled"), gt(s.shows.endsAt, new Date())));
  return rows.length;
}

partner.get("/screens/:id", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const found = await loadScreen(db, user.id, c.req.param("id"));
  if (!found) return c.json({ error: "not_found" }, 404);
  const { screen } = found;
  return c.json({
    id: screen.id,
    theatreId: screen.theatreId,
    name: screen.name,
    layout: screen.layout,
    capacity: screen.capacity,
    isActive: screen.isActive,
    upcomingShows: await upcomingShows(db, screen.id),
  });
});

partner.put("/screens/:id", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const found = await loadScreen(db, user.id, c.req.param("id"));
  if (!found) return c.json({ error: "not_found" }, 404);
  if (found.role !== "owner") return c.json({ error: "owner_only" }, 403);
  const body = screenSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const { name, layout } = body.data;
  const { screen } = found;

  if (name !== screen.name) {
    const [dupe] = await db
      .select({ id: s.screens.id })
      .from(s.screens)
      .where(and(eq(s.screens.theatreId, screen.theatreId), eq(s.screens.name, name)))
      .limit(1);
    if (dupe) return c.json({ error: "name_taken" }, 409);
  }
  const layoutChanged = JSON.stringify(layout) !== JSON.stringify(screen.layout);
  // Tickets already sold refer to seat numbers: never change seats under a scheduled show.
  if (layoutChanged && (await upcomingShows(db, screen.id)) > 0) return c.json({ error: "screen_has_shows" }, 409);

  await db
    .update(s.screens)
    .set({ name, layout, capacity: layoutSeatIds(layout).length, updatedAt: new Date() })
    .where(eq(s.screens.id, screen.id));
  return c.json({ ok: true });
});
