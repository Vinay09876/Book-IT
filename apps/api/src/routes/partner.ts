/**
 * Partner panel API: theatre owners apply, manage their theatre profile and screens.
 * Every route re-checks the session in the database and the caller's membership of the
 * theatre (owner or staff). Changes need "owner"; staff can see shows and scan tickets.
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
 *   POST /partner/shows/:id/cancel          cancel a show; its customers get full refunds (owner)
 *   POST /partner/shows/:id/refunds         send the next few refunds for a cancelled show (owner)
 *   PATCH /partner/shows/:id/prices         change prices (optionally of later shows too) (owner)
 *   GET  /partner/theatres/:id/payouts      bank details (masked) and weekly payouts (owner)
 *   PUT  /partner/theatres/:id/bank         set the payout bank account (owner)
 *   GET  /partner/theatres/:id/members      owner and staff (owner)
 *   POST /partner/theatres/:id/members      add staff by email (owner)
 *   DELETE /partner/theatres/:id/members/:userId  remove staff (owner)
 *   GET  /partner/theatres/:id/sales        sales by show date (?from=&to=, India dates) (owner)
 *   POST /partner/checkin                   scan a ticket at the gate (owner or staff of its theatre)
 *   GET  /partner/shows/:id/counter         a show for the box-office screen (owner or staff)
 *   POST /partner/shows/:id/hold            hold seats at the counter (owner or staff)
 *   DELETE /partner/shows/:id/hold/:holdId  give them back
 *   POST /partner/shows/:id/counter-sale    sell held seats; the theatre took the money (cash/UPI/card)
 */
import { Hono, type Context } from "hono";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { schema as s } from "@bookit/db";
import {
  addStaffSchema,
  bankDetailsSchema,
  editPricesSchema,
  PAYOUT_WEEKS_SHOWN,
  type PartnerPayouts,
  checkinSchema,
  COUNTER_SALES_UNTIL_MIN,
  counterHoldSchema,
  counterSaleSchema,
  effectivePrices,
  type CounterSaleResult,
  type CounterShow,
  type HoldResult,
  MAX_STAFF_PER_THEATRE,
  type CancelShowResult,
  type TheatreMember,
  CHECKIN_OPENS_MIN,
  layoutSeatIds,
  layoutSeatTypes,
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
import { DAY, istToUtc, istToday, MIN } from "../dates";
import { withDb, type Db } from "../db";
import { sendBankChanged, sendStaffInvite } from "../email";
import { mergeWeeks, owedByWeek, paidByWeek, recentWeeks } from "../payouts";
import { refundCancelledBookings } from "../refunds";
import { seatsFor } from "../seats";
import { ShowCancelled, ticketCode } from "./bookings";
import { loadShow } from "./catalog";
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
/** Booking closes when a show starts, so a new show must start a little after now. */
const MIN_LEAD_MIN = 15;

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
      demandPricing: s.shows.demandPricing,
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
          demandPricing: d.demandPricing,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: s.shows.id });
    result.created = inserted.length;
  }
  return c.json(result, result.created ? 201 : 200);
});

/** The show, if the caller owns its theatre. */
async function ownedShow(db: Db, userId: string, showId: string) {
  if (!uuid.test(showId)) return { error: "not_found" as const };
  const [show] = await db
    .select({
      id: s.shows.id,
      theatreId: s.shows.theatreId,
      status: s.shows.status,
      startsAt: s.shows.startsAt,
      screenId: s.shows.screenId,
      movieId: s.shows.movieId,
    })
    .from(s.shows)
    .where(eq(s.shows.id, showId));
  const role = show ? await memberRole(db, userId, show.theatreId) : null;
  if (!show || !role) return { error: "not_found" as const };
  if (role !== "owner") return { error: "owner_only" as const };
  return { show };
}

/** Sold bookings of a cancelled show: online ones (refunded by us) and counter ones (refunded by the theatre). */
async function cancelledBookings(db: Db, showId: string) {
  const rows = await db
    .select({ channel: s.bookings.channel, n: count() })
    .from(s.bookings)
    .where(and(eq(s.bookings.showId, showId), inArray(s.bookings.status, ["cancelled", "refunded"]), isNotNull(s.bookings.ticketCode)))
    .groupBy(s.bookings.channel);
  const n = (ch: string) => rows.find((r) => r.channel === ch)?.n ?? 0;
  return { bookings: n("online"), counterBookings: n("counter") };
}

/**
 * Cancel a show. Its confirmed bookings are cancelled in the same transaction and every customer
 * gets a full refund (ticket + fee) and an email; the first few refunds go out in this request.
 */
partner.post("/shows/:id/cancel", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const id = c.req.param("id");
  const found = await ownedShow(db, user.id, id);
  if ("error" in found) return c.json({ error: found.error }, found.error === "owner_only" ? 403 : 404);
  const { show } = found;

  if (show.status === "scheduled") {
    if (show.startsAt.getTime() <= Date.now()) return c.json({ error: "show_started" }, 409);
    // Taking the show's row lock makes a payment being confirmed right now either finish first
    // (then its booking is cancelled here too) or see "cancelled" and refund itself.
    await db.transaction(async (tx) => {
      await tx.update(s.shows).set({ status: "cancelled", updatedAt: new Date() }).where(and(eq(s.shows.id, id), eq(s.shows.status, "scheduled")));
      await tx
        .update(s.bookings)
        .set({ status: "cancelled", cancelledAt: new Date() })
        .where(and(eq(s.bookings.showId, id), eq(s.bookings.status, "confirmed")));
    });
  }
  const { remaining } = await refundCancelledBookings(c.env, db, { showId: id });
  return c.json({ ok: true, ...(await cancelledBookings(db, id)), remaining } satisfies CancelShowResult);
});

/** Send the next few refunds for a cancelled show (the panel calls this until none remain). */
partner.post("/shows/:id/refunds", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const id = c.req.param("id");
  const found = await ownedShow(db, user.id, id);
  if ("error" in found) return c.json({ error: found.error }, found.error === "owner_only" ? 403 : 404);
  if (found.show.status !== "cancelled") return c.json({ error: "show_not_cancelled" }, 409);
  const { remaining } = await refundCancelledBookings(c.env, db, { showId: id });
  return c.json({ ok: true, ...(await cancelledBookings(db, id)), remaining } satisfies CancelShowResult);
});

/** Change ticket prices. Tickets already sold keep what the customer paid. */
partner.patch("/shows/:id/prices", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const found = await ownedShow(db, user.id, c.req.param("id"));
  if ("error" in found) return c.json({ error: found.error }, found.error === "owner_only" ? 403 : 404);
  const { show } = found;
  if (show.status !== "scheduled") return c.json({ error: "show_cancelled" }, 409);
  if (show.startsAt.getTime() <= Date.now()) return c.json({ error: "show_started" }, 409);
  const body = editPricesSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);

  const [screen] = await db.select({ layout: s.screens.layout }).from(s.screens).where(eq(s.screens.id, show.screenId));
  const prices: Record<string, number> = {};
  for (const t of screen!.layout.seatTypes) {
    const p = body.data.prices[t.key];
    if (p === undefined) return c.json({ error: "invalid_body", details: [{ path: ["prices", t.key], message: `Set a price for ${t.label} seats` }] }, 400);
    prices[t.key] = p;
  }
  const updated = await db
    .update(s.shows)
    .set({ prices, demandPricing: body.data.demandPricing, updatedAt: new Date() })
    .where(
      body.data.alsoLaterShows
        ? and(
            eq(s.shows.screenId, show.screenId),
            eq(s.shows.movieId, show.movieId),
            eq(s.shows.status, "scheduled"),
            gte(s.shows.startsAt, show.startsAt),
            gt(s.shows.startsAt, new Date()),
          )
        : eq(s.shows.id, show.id),
    )
    .returning({ id: s.shows.id });
  return c.json({ updated: updated.length });
});

// ---------- payouts ----------
const ownerOnly = async (c: Context<AppEnv>) => {
  const user = await requireUser(c);
  if (!user) return { res: c.json({ error: "unauthorized" }, 401) };
  const theatreId = c.req.param("id")!;
  const role = await memberRole(c.get("db"), user.id, theatreId);
  if (!role) return { res: c.json({ error: "not_found" }, 404) };
  if (role !== "owner") return { res: c.json({ error: "owner_only" }, 403) };
  return { user, theatreId };
};

partner.get("/theatres/:id/payouts", async (c) => {
  const o = await ownerOnly(c);
  if ("res" in o) return o.res;
  const db = c.get("db");
  const [t] = await db
    .select({
      accountName: s.theatres.payoutAccountName,
      accountNumber: s.theatres.payoutAccountNumber,
      ifsc: s.theatres.payoutIfsc,
      updatedAt: s.theatres.payoutDetailsUpdatedAt,
    })
    .from(s.theatres)
    .where(eq(s.theatres.id, o.theatreId));
  const { from, to } = recentWeeks(PAYOUT_WEEKS_SHOWN);
  const [owed, paid] = await Promise.all([owedByWeek(db, from, to, [o.theatreId]), paidByWeek(db, from, to, [o.theatreId])]);
  const weeks = [...(mergeWeeks(owed, paid).get(o.theatreId)?.values() ?? [])].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  return c.json({
    bank:
      t?.accountNumber && t.accountName && t.ifsc
        ? { accountName: t.accountName, accountLast4: t.accountNumber.slice(-4), ifsc: t.ifsc, updatedAt: (t.updatedAt ?? new Date()).toISOString() }
        : null,
    weeks,
  } satisfies PartnerPayouts);
});

partner.put("/theatres/:id/bank", async (c) => {
  const o = await ownerOnly(c);
  if ("res" in o) return o.res;
  const body = bankDetailsSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const d = body.data;
  const db = c.get("db");
  const [t] = await db
    .update(s.theatres)
    .set({ payoutAccountName: d.accountName, payoutAccountNumber: d.accountNumber, payoutIfsc: d.ifsc, payoutDetailsUpdatedAt: new Date() })
    .where(eq(s.theatres.id, o.theatreId))
    .returning({ name: s.theatres.name });
  // Where the money goes is the most sensitive setting: always tell the owner it changed.
  const origin = c.env.WEB_ORIGINS.split(",")[0]!.trim();
  c.executionCtx.waitUntil(
    sendBankChanged(c.env, o.user.email, t!.name, d.accountNumber.slice(-4), `${origin}/partner/payouts?theatre=${o.theatreId}`).catch((e) =>
      console.error("Bank change email failed", e),
    ),
  );
  return c.json({ ok: true });
});

// ---------- staff ----------
partner.get("/theatres/:id/members", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const theatreId = c.req.param("id");
  const role = await memberRole(db, user.id, theatreId);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);
  return c.json({ members: await listMembers(db, theatreId) });
});

async function listMembers(db: Db, theatreId: string): Promise<TheatreMember[]> {
  const rows = await db
    .select({
      userId: s.users.id,
      email: s.users.email,
      name: s.users.name,
      role: s.theatreMembers.role,
      signedIn: s.users.emailVerified,
      addedAt: s.theatreMembers.createdAt,
    })
    .from(s.theatreMembers)
    .innerJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
    .where(eq(s.theatreMembers.theatreId, theatreId))
    .orderBy(desc(s.theatreMembers.role), asc(s.theatreMembers.createdAt));
  return rows.map((r) => ({ ...r, addedAt: r.addedAt.toISOString() }));
}

/** Add a staff member by email. They may not have an account yet: it is created, and they sign in with that email. */
partner.post("/theatres/:id/members", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const theatreId = c.req.param("id");
  const role = await memberRole(db, user.id, theatreId);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);
  const body = addStaffSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const { email } = body.data;

  const members = await listMembers(db, theatreId);
  if (members.some((m) => m.email.toLowerCase() === email)) return c.json({ error: "already_member" }, 409);
  if (members.filter((m) => m.role === "staff").length >= MAX_STAFF_PER_THEATRE) return c.json({ error: "too_many_staff" }, 409);

  await db.transaction(async (tx) => {
    // A new address gets an unverified account; signing in with it later verifies it.
    const rows = await tx.execute<{ id: string; role: string }>(sql`
      INSERT INTO users (email) VALUES (${email})
      ON CONFLICT ((lower(email))) DO UPDATE SET updated_at = now()
      RETURNING id, role`);
    const u = (rows as unknown as { id: string; role: string }[])[0]!;
    await tx.insert(s.theatreMembers).values({ theatreId, userId: u.id, role: "staff" }).onConflictDoNothing();
    if (u.role === "customer") await tx.update(s.users).set({ role: "partner" }).where(eq(s.users.id, u.id));
  });

  const [t] = await db.select({ name: s.theatres.name }).from(s.theatres).where(eq(s.theatres.id, theatreId));
  const origin = c.env.WEB_ORIGINS.split(",")[0]!.trim();
  c.executionCtx.waitUntil(
    sendStaffInvite(c.env, email, t!.name, `${origin}/partner`).catch((e) => console.error("Staff invite email failed", e)),
  );
  return c.json({ members: await listMembers(db, theatreId) }, 201);
});

partner.delete("/theatres/:id/members/:userId", async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const db = c.get("db");
  const theatreId = c.req.param("id");
  const memberId = c.req.param("userId");
  const role = await memberRole(db, user.id, theatreId);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (role !== "owner") return c.json({ error: "owner_only" }, 403);
  if (!uuid.test(memberId)) return c.json({ error: "not_found" }, 404);

  await db.transaction(async (tx) => {
    // Owners can't be removed here (that would leave a theatre with nobody in charge).
    const removed = await tx
      .delete(s.theatreMembers)
      .where(and(eq(s.theatreMembers.theatreId, theatreId), eq(s.theatreMembers.userId, memberId), eq(s.theatreMembers.role, "staff")))
      .returning({ userId: s.theatreMembers.userId });
    if (!removed.length) return;
    // No theatres left: back to an ordinary customer account (admins stay admins).
    const [left] = await tx.select({ n: count() }).from(s.theatreMembers).where(eq(s.theatreMembers.userId, memberId));
    if (!left?.n) await tx.update(s.users).set({ role: "customer" }).where(and(eq(s.users.id, memberId), eq(s.users.role, "partner")));
  });
  return c.json({ members: await listMembers(db, theatreId) });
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
      .where(and(inRange, inArray(s.bookings.status, ["confirmed", "refunded", "cancelled"]), isNotNull(s.bookings.ticketCode)))
      .orderBy(desc(s.bookings.confirmedAt))
      .limit(2000),
  ]);

  const showById = new Map(showRows.map((r) => [r.id, r]));
  const perShow = new Map<string, { tickets: number; ticketPaise: number; checkedIn: number }>();
  const report: SalesReport = {
    from,
    to,
    totals: { bookings: 0, tickets: 0, ticketPaise: 0, feePaise: 0, counterPaise: 0, counterTickets: 0, checkedIn: 0, refunded: 0 },
    days: [],
    shows: [],
    bookings: [],
  };
  for (const b of bookingRows) {
    const show = showById.get(b.showId)!;
    report.bookings.push({
      id: b.id,
      ticketCode: b.ticketCode,
      // "cancelled" = the show was cancelled and the refund is on its way.
      status: b.status === "confirmed" ? "confirmed" : "refunded",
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
    if (b.channel === "counter") {
      t.counterPaise += b.ticketPaise;
      t.counterTickets += n;
    }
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

// ---------- counter (box-office) sales ----------
/**
 * Walk-in customers buy at the theatre. Counter sales use the same seat object as online
 * bookings, so a seat can never be sold twice. The theatre takes the money itself (no
 * convenience fee), so counter sales are left out of payouts.
 */
async function counterShow(c: Context<AppEnv>) {
  const user = await requireUser(c);
  if (!user) return { res: c.json({ error: "unauthorized" }, 401) };
  const db = c.get("db");
  const show = await loadShow(db, c.req.param("id")!);
  if (!show || !(await memberRole(db, user.id, show.theatre.id))) return { res: c.json({ error: "not_found" }, 404) };
  const open = show.status === "scheduled" && Date.now() < show.startsAt.getTime() + COUNTER_SALES_UNTIL_MIN * MIN;
  return { user, db, show, open };
}

partner.get("/shows/:id/counter", async (c) => {
  const r = await counterShow(c);
  if ("res" in r) return r.res;
  const { show } = r;
  return c.json({
    id: show.id,
    theatreId: show.theatre.id,
    startsAt: show.startsAt.toISOString(),
    status: show.status,
    movieTitle: show.movie.title,
    language: show.language,
    format: show.format,
    screenName: show.screen.name,
    theatreName: show.theatre.name,
    layout: show.screen.layout,
    prices: show.prices,
    demandPricing: show.demandPricing,
    open: r.open,
  } satisfies CounterShow);
});

partner.post("/shows/:id/hold", async (c) => {
  const r = await counterShow(c);
  if ("res" in r) return r.res;
  if (!r.open) return c.json({ error: "counter_closed" }, 409);
  const body = counterHoldSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const valid = new Set(layoutSeatIds(r.show.screen.layout));
  const unknown = body.data.seatIds.filter((id) => !valid.has(id));
  if (unknown.length) return c.json({ error: "invalid_seats", unknown }, 400);
  const result = await seatsFor(c.env, r.show.id).hold(r.user.id, body.data.seatIds);
  if (!result.ok) return c.json({ error: result.reason, ...result }, 409);
  const prices = effectivePrices(r.show.prices, r.show.demandPricing, result.soldAtHold ?? 0, valid.size);
  return c.json({ ...result, prices } satisfies HoldResult);
});

partner.delete("/shows/:id/hold/:holdId", async (c) => {
  const r = await counterShow(c);
  if ("res" in r) return r.res;
  const ok = await seatsFor(c.env, r.show.id).release(c.req.param("holdId"), r.user.id);
  return c.json({ ok }, ok ? 200 : 404);
});

partner.post("/shows/:id/counter-sale", async (c) => {
  const r = await counterShow(c);
  if ("res" in r) return r.res;
  const { user, db, show } = r;
  const body = counterSaleSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const d = body.data;

  // A double tap on "Sold" gets the same ticket back instead of an error.
  const [done] = await db
    .select()
    .from(s.bookings)
    .where(and(eq(s.bookings.holdId, d.holdId), eq(s.bookings.soldByUserId, user.id), eq(s.bookings.channel, "counter")))
    .limit(1);
  if (done?.ticketCode && done.status === "confirmed")
    return c.json({
      bookingId: done.id,
      ticketCode: done.ticketCode,
      seats: done.seatIds,
      totalPaise: done.totalPaise,
      checkedIn: !!done.checkedInAt,
    } satisfies CounterSaleResult);

  if (!r.open) return c.json({ error: "counter_closed" }, 409);
  const seatObj = seatsFor(c.env, show.id);
  const hold = await seatObj.getHold(d.holdId, user.id);
  if (!hold) return c.json({ error: "hold_expired" }, 409);

  const types = layoutSeatTypes(show.screen.layout);
  const prices = effectivePrices(show.prices, show.demandPricing, hold.soldAtHold, types.size);
  const ticketAmountPaise = hold.seatIds.reduce((sum, id) => sum + (prices[types.get(id) ?? ""] ?? 0), 0);
  if (ticketAmountPaise <= 0) return c.json({ error: "invalid_price" }, 500);

  // 1. Seats: the seat object decides, exactly as for online bookings.
  const seats = await seatObj.confirm(d.holdId, hold.seatIds);
  if (!seats.ok) return c.json({ error: "seats_taken", unavailable: seats.conflict }, 409);

  // 2. Database: the unique (show, seat) key is the final guard.
  const bookingId = crypto.randomUUID();
  const code = ticketCode();
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      const [sh] = await tx.select({ status: s.shows.status }).from(s.shows).where(eq(s.shows.id, show.id)).for("share");
      if (sh?.status !== "scheduled") throw new ShowCancelled();
      await tx.insert(s.bookings).values({
        id: bookingId,
        userId: null,
        showId: show.id,
        seatIds: hold.seatIds,
        status: "confirmed",
        channel: "counter",
        ticketAmountPaise,
        convenienceFeePaise: 0,
        totalPaise: ticketAmountPaise,
        pricesPaid: prices,
        counterPaymentMethod: d.paymentMethod,
        holdId: d.holdId,
        ticketCode: code,
        soldByUserId: user.id,
        customerName: d.customerName || null,
        customerPhone: d.customerPhone || null,
        confirmedAt: now,
        checkedInAt: d.checkIn ? now : null,
      });
      await tx.insert(s.bookedSeats).values(
        hold.seatIds.map((seatId) => {
          const seatType = types.get(seatId) ?? "unknown";
          return { showId: show.id, seatId, bookingId, seatType, pricePaise: prices[seatType] ?? 0 };
        }),
      );
    });
  } catch (e) {
    // Nothing was sold: free this sale's seats again, except any the database says another
    // booking really has (only possible if the seat object and database disagreed).
    const inDb = await db
      .select({ seatId: s.bookedSeats.seatId })
      .from(s.bookedSeats)
      .where(and(eq(s.bookedSeats.showId, show.id), inArray(s.bookedSeats.seatId, hold.seatIds)));
    const keep = new Set(inDb.map((x) => x.seatId));
    await seatObj.unsell(hold.seatIds.filter((id) => !keep.has(id)));
    if (e instanceof ShowCancelled) return c.json({ error: "show_cancelled" }, 409);
    if ((e as { code?: string }).code === "23505" || (e as { cause?: { code?: string } }).cause?.code === "23505")
      return c.json({ error: "seats_taken" }, 409);
    throw e;
  }
  return c.json(
    { bookingId, ticketCode: code, seats: hold.seatIds, totalPaise: ticketAmountPaise, checkedIn: d.checkIn } satisfies CounterSaleResult,
    201,
  );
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
