/**
 * Public, read-only catalogue endpoints. Responses are cacheable at the edge:
 * browsing is ~90% of traffic and must not hit the database on every request.
 */
import { Hono } from "hono";
import { and, asc, eq, gt, gte, isNull, lt, or, sql } from "drizzle-orm";
import { schema as s } from "@bookit/db";
import { indiaToday } from "@bookit/shared";
import type { AppEnv } from "../types";

export const catalog = new Hono<AppEnv>();

const cache = (seconds: number) => `public, max-age=${seconds}, s-maxage=${seconds}, stale-while-revalidate=${seconds * 5}`;

/** Start and end (UTC) of a calendar day in India. `date` = YYYY-MM-DD. */
function istDayRange(date: string): [Date, Date] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const start = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) - 330 * 60_000);
  return [start, new Date(start.getTime() + 86_400_000)];
}

const istDateSql = sql<string>`to_char(${s.shows.startsAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`;

const movieCard = {
  id: s.movies.id,
  slug: s.movies.slug,
  title: s.movies.title,
  posterUrl: s.movies.posterUrl,
  certificate: s.movies.certificate,
  languages: s.movies.languages,
  genres: s.movies.genres,
  durationMin: s.movies.durationMin,
  releaseDate: s.movies.releaseDate,
};

/**
 * GET /cities
 * Every active city, with its centre (for "detect my location") and how many theatres
 * are open for booking there (0 = we're not in that city yet).
 */
catalog.get("/cities", async (c) => {
  const rows = await c
    .get("db")
    .select({
      id: s.cities.id,
      name: s.cities.name,
      slug: s.cities.slug,
      state: s.cities.state,
      lat: s.cities.latitude,
      lng: s.cities.longitude,
      theatres: sql<number>`count(${s.theatres.id})::int`,
    })
    .from(s.cities)
    .leftJoin(s.theatres, and(eq(s.theatres.cityId, s.cities.id), eq(s.theatres.status, "active")))
    .where(eq(s.cities.isActive, true))
    .groupBy(s.cities.id)
    .orderBy(asc(s.cities.name));
  c.header("Cache-Control", cache(300)); // short: a city opens as soon as its first theatre joins
  return c.json(rows);
});

/**
 * GET /movies?city=mumbai
 * nowShowing = movies with upcoming shows at active theatres in that city (including coming-soon
 * films open for advance booking); comingSoon = the other films not released yet (same rule as
 * isUpcoming in packages/shared). A released film without shows here is in neither list.
 */
catalog.get("/movies", async (c) => {
  const city = c.req.query("city");
  if (!city) return c.json({ error: "city_required" }, 400);
  const db = c.get("db");

  const nowShowingQuery = db
    .selectDistinctOn([s.movies.id], movieCard)
    .from(s.shows)
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .where(
      and(
        eq(s.cities.slug, city),
        eq(s.theatres.status, "active"),
        eq(s.shows.status, "scheduled"),
        gt(s.shows.startsAt, new Date()),
      ),
    )
    .orderBy(s.movies.id);

  const comingSoonQuery = db
    .select(movieCard)
    .from(s.movies)
    .where(and(eq(s.movies.status, "coming_soon"), or(isNull(s.movies.releaseDate), gt(s.movies.releaseDate, indiaToday()))))
    .orderBy(asc(s.movies.releaseDate))
    .limit(20);

  // Both queries go out together over the one connection.
  const [nowShowing, upcoming] = await Promise.all([nowShowingQuery, comingSoonQuery]);
  nowShowing.sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""));
  // A coming-soon film that already has shows here (advance booking) is bookable: list it under
  // Now showing only.
  const showing = new Set(nowShowing.map((m) => m.id));
  const comingSoon = upcoming.filter((m) => !showing.has(m.id));

  c.header("Cache-Control", cache(60));
  return c.json({ nowShowing, comingSoon });
});

/** GET /movies/:slug */
catalog.get("/movies/:slug", async (c) => {
  const [movie] = await c.get("db").select().from(s.movies).where(eq(s.movies.slug, c.req.param("slug"))).limit(1);
  if (!movie || movie.status === "draft") return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", cache(300));
  return c.json(movie);
});

/**
 * GET /movies/:slug/showtimes?city=mumbai&date=2026-12-19
 * Returns the dates that have shows, and the theatres + shows for `date`
 * (default: first available date).
 */
catalog.get("/movies/:slug/showtimes", async (c) => {
  const city = c.req.query("city");
  if (!city) return c.json({ error: "city_required" }, 400);
  const db = c.get("db");

  const base = and(
    eq(s.movies.slug, c.req.param("slug")),
    eq(s.cities.slug, city),
    eq(s.theatres.status, "active"),
    eq(s.shows.status, "scheduled"),
    gt(s.shows.startsAt, new Date()),
  );

  const datesQuery = db
    .selectDistinct({ date: istDateSql })
    .from(s.shows)
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .where(base)
    .orderBy(istDateSql)
    .limit(7);

  const requested = c.req.query("date");
  if (requested && !istDayRange(requested)) return c.json({ error: "invalid_date" }, 400);

  const showsOn = (range: [Date, Date]) =>
    db
      .select({
        showId: s.shows.id,
        startsAt: s.shows.startsAt,
        language: s.shows.language,
        format: s.shows.format,
        prices: s.shows.prices,
        theatreId: s.theatres.id,
        theatreName: s.theatres.name,
        theatreSlug: s.theatres.slug,
        theatreAddress: s.theatres.address,
      })
      .from(s.shows)
      .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
      .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
      .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
      .where(and(base, gte(s.shows.startsAt, range[0]), lt(s.shows.startsAt, range[1])))
      .orderBy(asc(s.theatres.name), asc(s.shows.startsAt));

  // With a date in the URL both queries run together; otherwise the first date is needed first.
  let dates: string[];
  let date: string | undefined;
  let rows: Awaited<ReturnType<typeof showsOn>>;
  if (requested) {
    const [d, r] = await Promise.all([datesQuery, showsOn(istDayRange(requested)!)]);
    dates = d.map((x) => x.date);
    date = requested;
    rows = r;
  } else {
    dates = (await datesQuery).map((x) => x.date);
    date = dates[0];
    rows = date ? await showsOn(istDayRange(date)!) : [];
  }

  const theatres = new Map<
    string,
    {
      id: string;
      name: string;
      slug: string;
      address: string;
      shows: { id: string; startsAt: Date; language: string; format: string; minPricePaise: number }[];
    }
  >();
  for (const r of rows) {
    let t = theatres.get(r.theatreId);
    if (!t) {
      t = { id: r.theatreId, name: r.theatreName, slug: r.theatreSlug, address: r.theatreAddress, shows: [] };
      theatres.set(r.theatreId, t);
    }
    t.shows.push({
      id: r.showId,
      startsAt: r.startsAt,
      language: r.language,
      format: r.format,
      minPricePaise: Math.min(...Object.values(r.prices)),
    });
  }

  c.header("Cache-Control", cache(60));
  return c.json({ dates, date: date ?? null, theatres: [...theatres.values()] });
});

/** Everything the seat page needs except live seat status. */
export async function loadShow(db: AppEnv["Variables"]["db"], showId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(showId)) return null;
  const [row] = await db
    .select({
      id: s.shows.id,
      startsAt: s.shows.startsAt,
      endsAt: s.shows.endsAt,
      language: s.shows.language,
      format: s.shows.format,
      prices: s.shows.prices,
      demandPricing: s.shows.demandPricing,
      status: s.shows.status,
      movie: { slug: s.movies.slug, title: s.movies.title, certificate: s.movies.certificate, durationMin: s.movies.durationMin },
      theatre: { id: s.theatres.id, name: s.theatres.name, address: s.theatres.address, status: s.theatres.status, convenienceFeePaise: s.theatres.convenienceFeePaise },
      city: { name: s.cities.name, slug: s.cities.slug },
      screen: { name: s.screens.name, layout: s.screens.layout },
    })
    .from(s.shows)
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
    .innerJoin(s.screens, eq(s.screens.id, s.shows.screenId))
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .where(eq(s.shows.id, showId))
    .limit(1);
  return row ?? null;
}

/** Can customers book this show online? Not if it was cancelled, has started, or its theatre is paused. */
export const bookableOnline = (show: NonNullable<Awaited<ReturnType<typeof loadShow>>>) =>
  show.status === "scheduled" && show.theatre.status === "active" && show.startsAt.getTime() > Date.now();

/** GET /shows/:showId */
catalog.get("/shows/:showId", async (c) => {
  const show = await loadShow(c.get("db"), c.req.param("showId"));
  if (!show) return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", cache(300));
  return c.json(show);
});
