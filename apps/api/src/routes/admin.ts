/**
 * Platform admin API (users.role = "admin"): approve or suspend theatres.
 *
 *   GET  /admin/theatres?status=pending     theatres with their owners
 *   POST /admin/theatres/:id/status         { status: "active" | "suspended", convenienceFeePaise? }
 *   GET  /admin/movies?status=&q=           movies, newest release first
 *   GET  /admin/movies/:id                  one movie, to edit
 *   POST /admin/movies                      add a movie
 *   PATCH /admin/movies/:id                 edit a movie
 *   PUT  /admin/movies/:id/poster           upload the poster (raw JPEG/PNG/WebP body, up to 2 MB)
 *   DELETE /admin/movies/:id/poster         remove the poster
 *   GET  /admin/wikidata/search?q=          find a film on Wikidata (free, CC0 data)
 *   GET  /admin/wikidata/:qid               a filled-in movie form from Wikidata + Wikipedia
 *   GET  /admin/payouts                     money owed to / paid to each theatre, per week (last 8 weeks)
 *   POST /admin/payouts                     { theatreId, weekStart, reference }: record a bank transfer
 */
import { Hono } from "hono";
import { and, count, desc, eq, gt, ilike, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { schema as s } from "@bookit/db";
import {
  fetchFilm,
  markPaidSchema,
  movieInputSchema,
  type AdminPayoutRow,
  MOVIE_STATUSES,
  searchFilms,
  wikipediaIntro,
  type AdminMovie,
  type AdminMovieRow,
  type MovieDraft,
  type WikidataHit,
} from "@bookit/shared";
import { withDb, type Db } from "../db";
import { addDays, mondayOf } from "../dates";
import { sendPayoutSent, sendTheatreStatus } from "../email";
import { mergeWeeks, owedByWeek, paidByWeek, recentWeeks, weekComplete } from "../payouts";
import { loadSessionUser } from "../session";
import { apiOrigin, MAX_POSTER_BYTES, posterKey, savePoster, sniffImage } from "./posters";
import type { AppEnv } from "../types";

export const admin = new Hono<AppEnv>();

admin.use("*", withDb, async (c, next) => {
  c.header("Cache-Control", "no-store");
  const user = await loadSessionUser(c, c.get("db"));
  if (!user) return c.json({ error: "unauthorized" }, 401);
  if (user.role !== "admin") return c.json({ error: "forbidden" }, 403);
  await next();
});

const statusQuery = z.enum(["pending", "active", "suspended"]);

admin.get("/theatres", async (c) => {
  const status = statusQuery.safeParse(c.req.query("status") ?? "pending");
  if (!status.success) return c.json({ error: "invalid_status" }, 400);
  const db = c.get("db");
  const rows = await db
    .select({
      id: s.theatres.id,
      name: s.theatres.name,
      status: s.theatres.status,
      address: s.theatres.address,
      pincode: s.theatres.pincode,
      phone: s.theatres.phone,
      gstin: s.theatres.gstin,
      convenienceFeePaise: s.theatres.convenienceFeePaise,
      createdAt: s.theatres.createdAt,
      city: { name: s.cities.name, state: s.cities.state },
      owner: { email: s.users.email, name: s.users.name },
    })
    .from(s.theatres)
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .leftJoin(s.theatreMembers, and(eq(s.theatreMembers.theatreId, s.theatres.id), eq(s.theatreMembers.role, "owner")))
    .leftJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
    .where(eq(s.theatres.status, status.data))
    .orderBy(desc(s.theatres.createdAt))
    .limit(200);
  return c.json({ theatres: rows });
});

const statusBody = z.object({
  status: z.enum(["active", "suspended"]),
  /** Per-ticket convenience fee in paise (₹0–₹100). */
  convenienceFeePaise: z.number().int().min(0).max(10_000).optional(),
});

admin.post("/theatres/:id/status", async (c) => {
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ error: "not_found" }, 404);
  const body = statusBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const db = c.get("db");
  const [before] = await db.select({ status: s.theatres.status }).from(s.theatres).where(eq(s.theatres.id, id)).limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  const [t] = await db
    .update(s.theatres)
    .set({
      status: body.data.status,
      ...(body.data.convenienceFeePaise !== undefined ? { convenienceFeePaise: body.data.convenienceFeePaise } : {}),
      updatedAt: new Date(),
    })
    .where(eq(s.theatres.id, id))
    .returning({ id: s.theatres.id, name: s.theatres.name });
  if (!t) return c.json({ error: "not_found" }, 404);

  const [owner] = await db
    .select({ email: s.users.email })
    .from(s.theatreMembers)
    .innerJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
    .where(and(eq(s.theatreMembers.theatreId, id), eq(s.theatreMembers.role, "owner")))
    .limit(1);
  if (owner) {
    const origin = c.env.WEB_ORIGINS.split(",")[0]!.trim();
    c.executionCtx.waitUntil(
      sendTheatreStatus(
        c.env,
        owner.email,
        t.name,
        body.data.status === "suspended" && before.status === "pending" ? "rejected" : body.data.status,
        `${origin}/partner`,
      ).catch((e) => console.error("Theatre email failed", e)),
    );
  }
  return c.json({ ok: true });
});

// ---------- movies ----------
const uuid = /^[0-9a-f-]{36}$/i;
const slugify = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "movie";

admin.get("/movies", async (c) => {
  const status = z.enum(MOVIE_STATUSES).safeParse(c.req.query("status"));
  const q = (c.req.query("q") ?? "").trim().slice(0, 80);
  const db = c.get("db");
  const rows = await db
    .select({
      id: s.movies.id,
      title: s.movies.title,
      slug: s.movies.slug,
      status: s.movies.status,
      releaseDate: s.movies.releaseDate,
      durationMin: s.movies.durationMin,
      languages: s.movies.languages,
      certificate: s.movies.certificate,
      posterUrl: s.movies.posterUrl,
      hasSynopsis: sql<boolean>`${s.movies.synopsis} is not null`,
    })
    .from(s.movies)
    .where(
      and(
        status.success ? eq(s.movies.status, status.data) : undefined,
        q ? ilike(s.movies.title, `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`) : undefined,
      ),
    )
    .orderBy(sql`${s.movies.releaseDate} desc nulls last`, s.movies.title)
    .limit(300);
  const shows = rows.length
    ? await db
        .select({ movieId: s.shows.movieId, n: count() })
        .from(s.shows)
        .where(and(inArray(s.shows.movieId, rows.map((r) => r.id)), eq(s.shows.status, "scheduled"), gt(s.shows.startsAt, new Date())))
        .groupBy(s.shows.movieId)
    : [];
  const showsBy = new Map(shows.map((r) => [r.movieId, r.n]));
  return c.json({ movies: rows.map((r): AdminMovieRow => ({ ...r, upcomingShows: showsBy.get(r.id) ?? 0 })) });
});

function toAdminMovie(m: typeof s.movies.$inferSelect): AdminMovie {
  return {
    id: m.id,
    slug: m.slug,
    posterUrl: m.posterUrl,
    title: m.title,
    status: m.status,
    releaseDate: m.releaseDate,
    durationMin: m.durationMin,
    languages: m.languages,
    genres: m.genres,
    certificate: m.certificate,
    synopsis: m.synopsis,
    synopsisSource: m.synopsisSource,
    cast: m.cast.map(({ name, role }) => (role ? { name, role } : { name })),
    trailerUrl: m.trailerUrl,
    wikidataId: m.wikidataId,
  };
}

admin.get("/movies/:id", async (c) => {
  const id = c.req.param("id");
  if (!uuid.test(id)) return c.json({ error: "not_found" }, 404);
  const [m] = await c.get("db").select().from(s.movies).where(eq(s.movies.id, id)).limit(1);
  return m ? c.json(toAdminMovie(m)) : c.json({ error: "not_found" }, 404);
});

/** The same Wikidata film can be added only once. */
async function wikidataTaken(db: Db, wikidataId: string | null, exceptId?: string) {
  if (!wikidataId) return false;
  const [m] = await db
    .select({ id: s.movies.id })
    .from(s.movies)
    .where(and(eq(s.movies.wikidataId, wikidataId), exceptId ? ne(s.movies.id, exceptId) : undefined))
    .limit(1);
  return !!m;
}

admin.post("/movies", async (c) => {
  const body = movieInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const d = body.data;
  if (await wikidataTaken(c.get("db"), d.wikidataId)) return c.json({ error: "movie_exists" }, 409);
  const db = c.get("db");

  // "Kaantha", then "Kaantha-2026", then "Kaantha-2026-2"…
  const base = slugify(d.title);
  const taken = new Set(
    (await db.select({ slug: s.movies.slug }).from(s.movies).where(ilike(s.movies.slug, `${base}%`))).map((r) => r.slug),
  );
  let slug = base;
  if (taken.has(slug) && d.releaseDate) slug = `${base}-${d.releaseDate.slice(0, 4)}`;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${d.releaseDate?.slice(0, 4) ?? "film"}-${n}`;

  const [m] = await db
    .insert(s.movies)
    .values({ ...d, synopsis: d.synopsis || null, synopsisSource: d.synopsis ? d.synopsisSource : null, slug })
    .returning();
  return c.json(toAdminMovie(m!), 201);
});

admin.patch("/movies/:id", async (c) => {
  const id = c.req.param("id");
  if (!uuid.test(id)) return c.json({ error: "not_found" }, 404);
  const body = movieInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const d = body.data;
  if (await wikidataTaken(c.get("db"), d.wikidataId, id)) return c.json({ error: "movie_exists" }, 409);
  const db = c.get("db");
  const [before] = await db.select({ durationMin: s.movies.durationMin }).from(s.movies).where(eq(s.movies.id, id)).limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  // Show end times were set from the running time: keep them right while shows are scheduled.
  if (d.durationMin !== before.durationMin) {
    const [n] = await db
      .select({ n: count() })
      .from(s.shows)
      .where(and(eq(s.shows.movieId, id), eq(s.shows.status, "scheduled"), gt(s.shows.endsAt, new Date())));
    if ((n?.n ?? 0) > 0) return c.json({ error: "duration_locked" }, 409);
  }
  const [m] = await db
    .update(s.movies)
    .set({ ...d, synopsis: d.synopsis || null, synopsisSource: d.synopsis ? d.synopsisSource : null, updatedAt: new Date() })
    .where(eq(s.movies.id, id))
    .returning();
  return c.json(toAdminMovie(m!));
});

// ---------- posters ----------
admin.put("/movies/:id/poster", async (c) => {
  const id = c.req.param("id");
  if (!uuid.test(id)) return c.json({ error: "not_found" }, 404);
  if (Number(c.req.header("content-length") ?? 0) > MAX_POSTER_BYTES) return c.json({ error: "poster_too_big" }, 413);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length > MAX_POSTER_BYTES) return c.json({ error: "poster_too_big" }, 413);
  const ext = bytes.length > 12 ? sniffImage(bytes) : null;
  if (!ext) return c.json({ error: "poster_not_image" }, 400);

  const db = c.get("db");
  const [before] = await db.select({ slug: s.movies.slug, posterUrl: s.movies.posterUrl }).from(s.movies).where(eq(s.movies.id, id)).limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);

  const origin = apiOrigin(c);
  const key = await savePoster(c.env.POSTERS, before.slug, bytes, ext);
  const [m] = await db
    .update(s.movies)
    .set({ posterUrl: `${origin}/posters/${key}`, updatedAt: new Date() })
    .where(eq(s.movies.id, id))
    .returning();
  const old = posterKey(before.posterUrl, origin);
  if (old) c.executionCtx.waitUntil(c.env.POSTERS.delete(old));
  return c.json(toAdminMovie(m!));
});

admin.delete("/movies/:id/poster", async (c) => {
  const id = c.req.param("id");
  if (!uuid.test(id)) return c.json({ error: "not_found" }, 404);
  const db = c.get("db");
  const [before] = await db.select({ posterUrl: s.movies.posterUrl }).from(s.movies).where(eq(s.movies.id, id)).limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  const [m] = await db.update(s.movies).set({ posterUrl: null, updatedAt: new Date() }).where(eq(s.movies.id, id)).returning();
  const old = posterKey(before.posterUrl, apiOrigin(c));
  if (old) c.executionCtx.waitUntil(c.env.POSTERS.delete(old));
  return c.json(toAdminMovie(m!));
});

// ---------- Wikidata ----------
admin.get("/wikidata/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return c.json({ results: [] });
  let found: Awaited<ReturnType<typeof searchFilms>>;
  try {
    found = await searchFilms(q);
  } catch (e) {
    console.error(e);
    return c.json({ error: "wikidata_unavailable" }, 502);
  }
  const ids = found.map((f) => f.wikidataId);
  const have = ids.length
    ? await c.get("db").select({ id: s.movies.id, wikidataId: s.movies.wikidataId }).from(s.movies).where(inArray(s.movies.wikidataId, ids))
    : [];
  const byQid = new Map(have.map((m) => [m.wikidataId, m.id]));
  return c.json({ results: found.map((f): WikidataHit => ({ ...f, movieId: byQid.get(f.wikidataId) ?? null })) });
});

admin.get("/wikidata/:qid", async (c) => {
  const qid = c.req.param("qid");
  if (!/^Q\d{1,12}$/.test(qid)) return c.json({ error: "not_found" }, 404);
  let film: Awaited<ReturnType<typeof fetchFilm>>;
  try {
    film = await fetchFilm(qid);
  } catch (e) {
    console.error(e);
    return c.json({ error: "wikidata_unavailable" }, 502);
  }
  if (!film) return c.json({ error: "not_found" }, 404);
  const intro = film.wikipediaUrl ? await wikipediaIntro(film.wikipediaUrl).catch(() => null) : null;
  const [existing] = await c.get("db").select({ id: s.movies.id }).from(s.movies).where(eq(s.movies.wikidataId, qid)).limit(1);
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const draft: MovieDraft = {
    movieId: existing?.id ?? null,
    wikidataId: qid,
    title: film.title,
    status: film.releaseDate && film.releaseDate <= today ? "now_showing" : "coming_soon",
    releaseDate: film.releaseDate,
    // Unknown running time: the admin must type it (shows are scheduled with it).
    durationMin: film.durationMin ?? 0,
    languages: film.languages,
    genres: film.genres,
    certificate: null,
    synopsis: intro?.text ?? null,
    synopsisSource: intro?.url ?? null,
    cast: [...(film.director ? [{ name: film.director, role: "Director" }] : []), ...film.cast.map((name) => ({ name }))],
    trailerUrl: null,
  };
  return c.json(draft);
});

// ---------- payouts ----------
const weekLabel = (monday: string) => {
  const f = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
  return `${f.format(new Date(`${monday}T00:00:00Z`))} – ${f.format(new Date(`${addDays(monday, 6)}T00:00:00Z`))}`;
};

/** Every theatre's money per week (last 8 weeks, newest first), with bank details to pay it. */
admin.get("/payouts", async (c) => {
  const db = c.get("db");
  const { from, to } = recentWeeks(8);
  const [owed, paid] = await Promise.all([owedByWeek(db, from, to), paidByWeek(db, from, to)]);
  const merged = mergeWeeks(owed, paid);
  const ids = [...merged.keys()];
  if (!ids.length) return c.json({ rows: [] });
  const theatres = await db
    .select({
      id: s.theatres.id,
      name: s.theatres.name,
      city: s.cities.name,
      accountName: s.theatres.payoutAccountName,
      accountNumber: s.theatres.payoutAccountNumber,
      ifsc: s.theatres.payoutIfsc,
      updatedAt: s.theatres.payoutDetailsUpdatedAt,
      ownerEmail: s.users.email,
      ownerName: s.users.name,
    })
    .from(s.theatres)
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .leftJoin(s.theatreMembers, and(eq(s.theatreMembers.theatreId, s.theatres.id), eq(s.theatreMembers.role, "owner")))
    .leftJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
    .where(inArray(s.theatres.id, ids));
  const rows: AdminPayoutRow[] = theatres.flatMap((t) =>
    [...merged.get(t.id)!.values()].map((w) => ({
      ...w,
      theatre: { id: t.id, name: t.name, city: t.city },
      owner: t.ownerEmail ? { email: t.ownerEmail, name: t.ownerName } : null,
      bank:
        t.accountName && t.accountNumber && t.ifsc
          ? { accountName: t.accountName, accountNumber: t.accountNumber, ifsc: t.ifsc, updatedAt: (t.updatedAt ?? new Date()).toISOString() }
          : null,
    })),
  );
  rows.sort((a, b) => b.weekStart.localeCompare(a.weekStart) || a.theatre.name.localeCompare(b.theatre.name));
  return c.json({ rows });
});

/** Record that the week's money was transferred. The amount is worked out here, not sent by the browser. */
admin.post("/payouts", async (c) => {
  const body = markPaidSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const { theatreId, weekStart, reference } = body.data;
  if (mondayOf(weekStart) !== weekStart) return c.json({ error: "invalid_week" }, 400);
  if (!weekComplete(weekStart)) return c.json({ error: "week_not_over" }, 409);
  const db = c.get("db");
  const user = (await loadSessionUser(c, db))!;
  const [t] = await db
    .select({ name: s.theatres.name, accountNumber: s.theatres.payoutAccountNumber })
    .from(s.theatres)
    .where(eq(s.theatres.id, theatreId));
  if (!t) return c.json({ error: "not_found" }, 404);
  if (!t.accountNumber) return c.json({ error: "no_bank_details" }, 409);
  const [owed] = await owedByWeek(db, weekStart, addDays(weekStart, 7), [theatreId]);
  if (!owed?.amountPaise) return c.json({ error: "nothing_owed" }, 409);

  const last4 = t.accountNumber.slice(-4);
  const [p] = await db
    .insert(s.payouts)
    .values({ theatreId, weekStart, amountPaise: owed.amountPaise, tickets: owed.tickets, reference, accountLast4: last4, paidByUserId: user.id })
    .onConflictDoNothing()
    .returning({ id: s.payouts.id });
  if (!p) return c.json({ error: "already_paid" }, 409);

  const [owner] = await db
    .select({ email: s.users.email })
    .from(s.theatreMembers)
    .innerJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
    .where(and(eq(s.theatreMembers.theatreId, theatreId), eq(s.theatreMembers.role, "owner")))
    .limit(1);
  if (owner) {
    const origin = c.env.WEB_ORIGINS.split(",")[0]!.trim();
    c.executionCtx.waitUntil(
      sendPayoutSent(c.env, {
        to: owner.email,
        theatreName: t.name,
        weekLabel: weekLabel(weekStart),
        amountPaise: owed.amountPaise,
        tickets: owed.tickets,
        reference,
        last4,
        panelUrl: `${origin}/partner/payouts?theatre=${theatreId}`,
      }).catch((e) => console.error("Payout email failed", e)),
    );
  }
  return c.json({ ok: true, amountPaise: owed.amountPaise }, 201);
});
