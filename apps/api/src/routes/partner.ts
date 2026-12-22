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
 *   GET  /partner/movies                    movies a theatre can schedule
 *   GET  /partner/theatres/:id/shows        the schedule (?from=YYYY-MM-DD&days=7, India dates)
 *   POST /partner/theatres/:id/shows        schedule one movie on one screen for dates × times (owner)
 *   POST /partner/shows/:id/cancel          cancel a show nobody has booked yet (owner)
 *   GET  /partner/theatres/:id/sales        sales by show date (?from=&to=, India dates) (owner)
 *   POST /partner/checkin                   scan a ticket at the gate (owner or staff of its theatre)
 */
import { Hono, type Context } from "hono";
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt } from "drizzle-orm";
import { schema as s } from "@bookit/db";
import {
  checkinSchema,
  CHECKIN_OPENS_MIN,
  layoutSeatIds,
  SALES_MAX_DAYS,
  scheduleShowsSchema,
  screenSchema,
  SCHEDULE_DAYS_AHEAD,
  SHOW_GAP_MIN,
  theatreProfileSchema,
  type PartnerShow,
  type CheckinResult,
  type CheckinTicket,
  type PartnerTheatre,
  type SalesReport,
  type ScheduleResult,
  type SchedulableMovie,
} from "@bookit/shared";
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

// ---------- movies & shows ----------
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
/** Booking closes when a show starts, so a new show must start a little after now. */
const MIN_LEAD_MIN = 15;
/** A wall-clock date and time in India as a UTC Date. */
const istToUtc = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);
const istToday = () => new Date(Date.now() + 330 * MIN).toISOString().slice(0, 10);

partner.get("/movies", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const rows = await c
    .get("db")
    .select({
      id: s.movies.id,
      title: s.movies.title,
      languages: s.movies.languages,
      durationMin: s.movies.durationMin,
      certificate: s.movies.certificate,
      posterUrl: s.movies.posterUrl,
      status: s.movies.status,
      releaseDate: s.movies.releaseDate,
    })
    .from(s.movies)
    .where(inArray(s.movies.status, ["now_showing", "coming_soon"]))
    .orderBy(asc(s.movies.title));
  return c.json({ movies: rows as SchedulableMovie[] });
});

partner.get("/theatres/:id/shows", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const theatreId = c.req.param("id");
  if (!(await memberRole(db, user.id, theatreId))) return c.json({ error: "not_found" }, 404);
  const fromQ = c.req.query("from");
  const from = fromQ && /^\d{4}-\d{2}-\d{2}$/.test(fromQ) ? fromQ : istToday();
  const days = Math.min(31, Math.max(1, Number(c.req.query("days")) || 7));
  const start = istToUtc(from, "00:00");
  if (Number.isNaN(start.getTime())) return c.json({ error: "invalid_date" }, 400);

  const rows = await db
    .select({
      id: s.shows.id,
      startsAt: s.shows.startsAt,
      endsAt: s.shows.endsAt,
      language: s.shows.language,
      format: s.shows.format,
      prices: s.shows.prices,
      status: s.shows.status,
      movie: { id: s.movies.id, title: s.movies.title, certificate: s.movies.certificate },
      screen: { id: s.screens.id, name: s.screens.name, capacity: s.screens.capacity },
    })
    .from(s.shows)
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.screens, eq(s.screens.id, s.shows.screenId))
    .where(and(eq(s.shows.theatreId, theatreId), gte(s.shows.startsAt, start), lt(s.shows.startsAt, new Date(start.getTime() + days * DAY))))
    .orderBy(asc(s.shows.startsAt), asc(s.screens.name));
  const sold = rows.length
    ? await db
        .select({ showId: s.bookedSeats.showId, n: count() })
        .from(s.bookedSeats)
        .where(inArray(s.bookedSeats.showId, rows.map((r) => r.id)))
        .groupBy(s.bookedSeats.showId)
    : [];
  const soldBy = new Map(sold.map((r) => [r.showId, r.n]));
  const shows: PartnerShow[] = rows.map((r) => ({
    ...r,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    sold: soldBy.get(r.id) ?? 0,
  }));
  return c.json({ from, days, shows });
});

partner.post("/theatres/:id/shows", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const theatreId = c.req.param("id");
  const role = await memberRole(db, user.id, theatreId);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);
  const body = scheduleShowsSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const d = body.data;
  const bad = (path: (string | number)[], message: string) => c.json({ error: "invalid_body", details: [{ path, message }] }, 400);

  const [screen] = await db
    .select()
    .from(s.screens)
    .where(and(eq(s.screens.id, d.screenId), eq(s.screens.theatreId, theatreId)))
    .limit(1);
  if (!screen) return bad(["screenId"], "Choose one of your screens");
  if (!screen.isActive) return bad(["screenId"], "This screen is switched off");
  const [movie] = await db.select().from(s.movies).where(eq(s.movies.id, d.movieId)).limit(1);
  if (!movie || (movie.status !== "now_showing" && movie.status !== "coming_soon")) return bad(["movieId"], "This movie can't be scheduled");
  if (!movie.languages.includes(d.language)) return bad(["language"], `${movie.title} is available in ${movie.languages.join(", ")}`);

  // A price for every seat type on this screen (and only those).
  const prices: Record<string, number> = {};
  for (const t of screen.layout.seatTypes) {
    const p = d.prices[t.key];
    if (p === undefined) return bad(["prices", t.key], `Set a price for ${t.label} seats`);
    prices[t.key] = p;
  }

  // Every date × time, in India time.
  const now = Date.now();
  const lastAllowed = now + SCHEDULE_DAYS_AHEAD * DAY;
  const wanted = [...new Set(d.dates)]
    .flatMap((date) => [...new Set(d.times)].map((time) => istToUtc(date, time)))
    .filter((t) => !Number.isNaN(t.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  const result: ScheduleResult = { created: 0, skipped: [] };
  const gap = SHOW_GAP_MIN * MIN;
  const length = movie.durationMin * MIN;

  // Shows already on this screen around those times.
  const taken = wanted.length
    ? (
        await db
          .select({ startsAt: s.shows.startsAt, endsAt: s.shows.endsAt, title: s.movies.title })
          .from(s.shows)
          .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
          .where(
            and(
              eq(s.shows.screenId, screen.id),
              eq(s.shows.status, "scheduled"),
              gt(s.shows.endsAt, new Date(wanted[0]!.getTime() - gap)),
              lt(s.shows.startsAt, new Date(wanted.at(-1)!.getTime() + length + gap)),
            ),
          )
      ).map((r) => ({ start: r.startsAt.getTime(), end: r.endsAt.getTime(), title: r.title }))
    : [];

  const accepted: { start: number; end: number }[] = [];
  for (const t of wanted) {
    const start = t.getTime();
    const end = start + length;
    if (start < now + MIN_LEAD_MIN * MIN) {
      result.skipped.push({ startsAt: t.toISOString(), reason: "past" });
      continue;
    }
    if (start > lastAllowed) {
      result.skipped.push({ startsAt: t.toISOString(), reason: "too_far" });
      continue;
    }
    // Shows on one screen need the movie's length plus a short gap between them.
    const clash = [...taken, ...accepted.map((a) => ({ ...a, title: movie.title }))].find((o) => start < o.end + gap && o.start < end + gap);
    if (clash) {
      result.skipped.push({ startsAt: t.toISOString(), reason: "clash", clash: { title: clash.title, startsAt: new Date(clash.start).toISOString() } });
      continue;
    }
    accepted.push({ start, end });
  }

  if (accepted.length) {
    const inserted = await db
      .insert(s.shows)
      .values(
        accepted.map((a) => ({
          movieId: movie.id,
          screenId: screen.id,
          theatreId,
          startsAt: new Date(a.start),
          endsAt: new Date(a.end),
          language: d.language,
          format: d.format,
          prices,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: s.shows.id });
    result.created = inserted.length;
  }
  return c.json(result, result.created ? 201 : 200);
});

partner.post("/shows/:id/cancel", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const id = c.req.param("id");
  if (!uuid.test(id)) return c.json({ error: "not_found" }, 404);
  const [show] = await db.select({ theatreId: s.shows.theatreId, status: s.shows.status, startsAt: s.shows.startsAt }).from(s.shows).where(eq(s.shows.id, id));
  const role = show ? await memberRole(db, user.id, show.theatreId) : null;
  if (!show || !role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);
  if (show.status === "cancelled") return c.json({ ok: true });
  if (show.startsAt.getTime() <= Date.now()) return c.json({ error: "show_started" }, 409);

  // Cancel only while nobody holds a ticket. The row lock makes a payment being confirmed right
  // now either finish first (then we see its seats and stop) or see "cancelled" and refund.
  const HasBookings = class extends Error {};
  try {
    await db.transaction(async (tx) => {
      await tx.update(s.shows).set({ status: "cancelled", updatedAt: new Date() }).where(and(eq(s.shows.id, id), eq(s.shows.status, "scheduled")));
      const [n] = await tx.select({ n: count() }).from(s.bookedSeats).where(eq(s.bookedSeats.showId, id));
      if ((n?.n ?? 0) > 0) throw new HasBookings();
    });
  } catch (e) {
    if (e instanceof HasBookings) return c.json({ error: "show_has_bookings" }, 409);
    throw e;
  }
  return c.json({ ok: true });
});

// ---------- sales ----------
partner.get("/theatres/:id/sales", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const theatreId = c.req.param("id");
  const role = await memberRole(db, user.id, theatreId);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);

  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  const today = istToday();
  const from = ymd.test(c.req.query("from") ?? "") ? c.req.query("from")! : today;
  const to = ymd.test(c.req.query("to") ?? "") ? c.req.query("to")! : from;
  const start = istToUtc(from, "00:00");
  const end = new Date(istToUtc(to, "00:00").getTime() + DAY);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return c.json({ error: "invalid_date" }, 400);
  if (end.getTime() - start.getTime() > SALES_MAX_DAYS * DAY) return c.json({ error: "range_too_long" }, 400);

  const inRange = and(eq(s.shows.theatreId, theatreId), gte(s.shows.startsAt, start), lt(s.shows.startsAt, end));
  const [showRows, bookingRows] = await Promise.all([
    db
      .select({
        id: s.shows.id,
        startsAt: s.shows.startsAt,
        status: s.shows.status,
        movieTitle: s.movies.title,
        screenName: s.screens.name,
        capacity: s.screens.capacity,
      })
      .from(s.shows)
      .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
      .innerJoin(s.screens, eq(s.screens.id, s.shows.screenId))
      .where(inRange)
      .orderBy(asc(s.shows.startsAt), asc(s.screens.name)),
    db
      .select({
        id: s.bookings.id,
        ticketCode: s.bookings.ticketCode,
        status: s.bookings.status,
        channel: s.bookings.channel,
        seats: s.bookings.seatIds,
        ticketPaise: s.bookings.ticketAmountPaise,
        feePaise: s.bookings.convenienceFeePaise,
        confirmedAt: s.bookings.confirmedAt,
        checkedInAt: s.bookings.checkedInAt,
        showId: s.shows.id,
      })
      .from(s.bookings)
      .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
      .where(and(inRange, inArray(s.bookings.status, ["confirmed", "refunded"])))
      .orderBy(desc(s.bookings.confirmedAt))
      .limit(2000),
  ]);

  const showById = new Map(showRows.map((r) => [r.id, r]));
  const perShow = new Map<string, { tickets: number; ticketPaise: number; checkedIn: number }>();
  const report: SalesReport = {
    from,
    to,
    totals: { bookings: 0, tickets: 0, ticketPaise: 0, feePaise: 0, checkedIn: 0, refunded: 0 },
    days: [],
    shows: [],
    bookings: [],
  };
  for (const b of bookingRows) {
    const show = showById.get(b.showId)!;
    report.bookings.push({
      id: b.id,
      ticketCode: b.ticketCode,
      status: b.status as "confirmed" | "refunded",
      channel: b.channel,
      seats: b.seats,
      ticketPaise: b.ticketPaise,
      feePaise: b.feePaise,
      confirmedAt: b.confirmedAt?.toISOString() ?? null,
      checkedInAt: b.checkedInAt?.toISOString() ?? null,
      show: { id: show.id, startsAt: show.startsAt.toISOString(), movieTitle: show.movieTitle, screenName: show.screenName },
    });
    if (b.status !== "confirmed") {
      report.totals.refunded++;
      continue;
    }
    const n = b.seats.length;
    const t = report.totals;
    t.bookings++;
    t.tickets += n;
    t.ticketPaise += b.ticketPaise;
    t.feePaise += b.feePaise;
    if (b.checkedInAt) t.checkedIn += n;
    const ps = perShow.get(b.showId) ?? { tickets: 0, ticketPaise: 0, checkedIn: 0 };
    ps.tickets += n;
    ps.ticketPaise += b.ticketPaise;
    if (b.checkedInAt) ps.checkedIn += n;
    perShow.set(b.showId, ps);
  }
  const days = new Map<string, { tickets: number; ticketPaise: number }>();
  for (const r of showRows) {
    const ps = perShow.get(r.id) ?? { tickets: 0, ticketPaise: 0, checkedIn: 0 };
    if (r.status === "cancelled" && ps.tickets === 0) continue;
    report.shows.push({ ...r, startsAt: r.startsAt.toISOString(), ...ps });
    const date = new Date(r.startsAt.getTime() + 330 * MIN).toISOString().slice(0, 10);
    const d = days.get(date) ?? { tickets: 0, ticketPaise: 0 };
    d.tickets += ps.tickets;
    d.ticketPaise += ps.ticketPaise;
    days.set(date, d);
  }
  report.days = [...days].map(([date, d]) => ({ date, ...d }));
  return c.json(report);
});

// ---------- gate check-in ----------
partner.post("/checkin", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const body = checkinSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  // The QR holds "BOOKIT:CODE"; staff may also type the code from the ticket.
  const code = body.data.code.toUpperCase().replace(/^BOOKIT:/, "").replace(/[\s-]/g, "");
  const db = c.get("db");
  const notFound = () => c.json({ result: "not_found" } satisfies CheckinResult);
  if (!/^[A-Z0-9]{4,32}$/.test(code)) return notFound();

  const [row] = await db
    .select({
      id: s.bookings.id,
      status: s.bookings.status,
      seats: s.bookings.seatIds,
      checkedInAt: s.bookings.checkedInAt,
      customerName: s.bookings.customerName,
      userName: s.users.name,
      theatreId: s.shows.theatreId,
      showStatus: s.shows.status,
      startsAt: s.shows.startsAt,
      endsAt: s.shows.endsAt,
      movieTitle: s.movies.title,
      screenName: s.screens.name,
      theatreName: s.theatres.name,
    })
    .from(s.bookings)
    .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.screens, eq(s.screens.id, s.shows.screenId))
    .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
    .leftJoin(s.users, eq(s.users.id, s.bookings.userId))
    .where(eq(s.bookings.ticketCode, code))
    .limit(1);
  // A ticket for someone else's theatre looks exactly like an unknown code.
  if (!row || !(await memberRole(db, user.id, row.theatreId))) return notFound();

  const ticket: CheckinTicket = {
    ticketCode: code,
    seats: [...row.seats].sort(),
    firstName: (row.customerName ?? row.userName)?.trim().split(/\s+/)[0] ?? null,
    movieTitle: row.movieTitle,
    screenName: row.screenName,
    theatreName: row.theatreName,
    startsAt: row.startsAt.toISOString(),
  };
  const reply = (r: CheckinResult) => c.json(r);
  if (row.status === "refunded" || row.status === "cancelled") return reply({ result: "refunded", ticket });
  if (row.status !== "confirmed") return reply({ result: "not_paid", ticket });
  if (row.showStatus !== "scheduled") return reply({ result: "show_cancelled", ticket });
  if (row.checkedInAt) return reply({ result: "already", ticket, checkedInAt: row.checkedInAt.toISOString() });
  const now = Date.now();
  if (now < row.startsAt.getTime() - CHECKIN_OPENS_MIN * MIN) return reply({ result: "too_early", ticket });
  if (now > row.endsAt.getTime()) return reply({ result: "show_over", ticket });

  // Only one scan can win, even if two gates scan the same ticket at the same moment.
  const [marked] = await db
    .update(s.bookings)
    .set({ checkedInAt: new Date() })
    .where(and(eq(s.bookings.id, row.id), isNull(s.bookings.checkedInAt)))
    .returning({ at: s.bookings.checkedInAt });
  if (!marked) {
    const [again] = await db.select({ at: s.bookings.checkedInAt }).from(s.bookings).where(eq(s.bookings.id, row.id));
    return reply({ result: "already", ticket, checkedInAt: (again?.at ?? new Date()).toISOString() });
  }
  return reply({ result: "admitted", ticket });
});
