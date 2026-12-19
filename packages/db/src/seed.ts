/**
 * Demo data for development: cities, theatres, screens, movies, a week of shows.
 *
 *   npm run db:seed            # refuses if data already exists
 *   npm run db:seed -- --reset # wipes ALL tables first (development only!)
 *
 * Movies: real recent and upcoming Indian releases from Wikidata (CC0, free for commercial use).
 * If Wikidata can't be reached, built-in sample movies are used instead.
 * Plus hand-entered films Wikidata lacks (catalog-extra.ts, e.g. new Telugu releases).
 * Wikidata has no posters, and runtime is often missing (DEFAULT_RUNTIME is used): admins fill these in.
 * Posters added with `npm run posters` are re-attached by slug.
 * Theatres are fictional placeholders until real partners are onboarded.
 */
import { sql } from "drizzle-orm";
import {
  fetchIndianFilms,
  layoutSeatIds,
  seatLayoutSchema,
  type SeatLayout,
  type WikidataFilm,
} from "@bookit/shared";
import { EXTRA_MOVIES } from "./catalog-extra";
import { createDb } from "./index";
import { posterUrlFor } from "./poster-files";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}

const DATABASE_URL = process.env.DATABASE_URL;
const RESET = process.argv.includes("--reset");
if (!DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");

const db = createDb(DATABASE_URL);

// ---------- helpers ----------
const slugify = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A UTC Date for a wall-clock time in India (UTC+5:30). */
function istDate(dayOffset: number, hh: number, mm: number): Date {
  const nowIst = new Date(Date.now() + 330 * 60_000);
  return new Date(
    Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + dayOffset, hh, mm) -
      330 * 60_000,
  );
}

/** Rows of seats with aisles; type chosen by row. */
function buildLayout(rows: { labels: string; type: string }[], perRow: number, aisles: number[]): SeatLayout {
  const layout: SeatLayout = {
    seatTypes: [
      { key: "classic", label: "Classic" },
      { key: "premium", label: "Premium" },
      { key: "recliner", label: "Recliner" },
    ].filter((t) => rows.some((r) => r.type === t.key)),
    rows: rows.flatMap((g) =>
      [...g.labels].map((label) => {
        const cells: SeatLayout["rows"][number]["cells"] = [];
        for (let n = 1; n <= perRow; n++) {
          cells.push({ id: `${label}${n}`, type: g.type });
          if (aisles.includes(n)) cells.push(null);
        }
        return { label, cells };
      }),
    ),
  };
  return seatLayoutSchema.parse(layout);
}

type MovieSeed = Omit<typeof s.movies.$inferInsert, "id" | "createdAt" | "updatedAt">;

// ---------- movies ----------
/** Used for scheduling when Wikidata has no runtime. Admins correct it later. */
const DEFAULT_RUNTIME = 150;

function filmToSeed(f: WikidataFilm, status: "now_showing" | "coming_soon"): MovieSeed {
  return {
    title: f.title,
    slug: `${slugify(f.title) || "movie"}-${f.wikidataId.toLowerCase()}`,
    synopsis: null,
    durationMin: f.durationMin ?? DEFAULT_RUNTIME,
    languages: f.languages.slice(0, 3),
    genres: f.genres,
    cast: f.cast.map((name) => ({ name })),
    releaseDate: f.releaseDate,
    wikidataId: f.wikidataId,
    status,
  };
}

/** Indian films released in the last ~7 weeks (now showing) and the next ~6 weeks (coming soon). */
async function moviesFromWikidata(): Promise<MovieSeed[]> {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const today = day(0);
  const films = (await fetchIndianFilms(day(-50), day(40))).filter((f) => f.languages.length > 0 && f.releaseDate);
  const nowShowing = films.filter((f) => f.releaseDate! <= today).slice(-10); // 10 most recent
  const comingSoon = films.filter((f) => f.releaseDate! > today).slice(0, 6);
  return [
    ...nowShowing.map((f) => filmToSeed(f, "now_showing")),
    ...comingSoon.map((f) => filmToSeed(f, "coming_soon")),
  ];
}

/** Hand-entered films (see catalog-extra.ts); status follows today's date. */
function extraMovies(): MovieSeed[] {
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return EXTRA_MOVIES.map((m) => ({
    title: m.title,
    slug: slugify(m.title),
    synopsis: null,
    durationMin: m.durationMin ?? DEFAULT_RUNTIME,
    languages: m.languages,
    genres: m.genres ?? [],
    cast: [...(m.director ? [{ name: m.director, role: "Director" }] : []), ...m.cast.map((name) => ({ name }))],
    releaseDate: m.releaseDate,
    status: m.releaseDate <= today ? "now_showing" : "coming_soon",
  }));
}

const SAMPLE_MOVIES: MovieSeed[] = [
  { title: "Monsoon Express", slug: "monsoon-express", durationMin: 148, languages: ["Hindi", "English"], genres: ["Drama", "Thriller"], certificate: "UA13+", status: "now_showing", synopsis: "Sample movie for development." },
  { title: "Northbound", slug: "northbound", durationMin: 124, languages: ["English"], genres: ["Thriller"], certificate: "UA", status: "now_showing", synopsis: "Sample movie for development." },
  { title: "Ghar Ki Chabi", slug: "ghar-ki-chabi", durationMin: 132, languages: ["Hindi"], genres: ["Comedy", "Family"], certificate: "U", status: "now_showing", synopsis: "Sample movie for development." },
  { title: "Iron Monsoon", slug: "iron-monsoon", durationMin: 165, languages: ["Telugu", "Hindi"], genres: ["Action"], certificate: "A", status: "now_showing", synopsis: "Sample movie for development." },
  { title: "Paper Kites", slug: "paper-kites", durationMin: 118, languages: ["Hindi"], genres: ["Romance"], certificate: "U", status: "coming_soon", synopsis: "Sample movie for development." },
];

// ---------- main ----------
async function main() {
  if (RESET) {
    console.log("Resetting all tables…");
    await db.execute(sql`TRUNCATE booked_seats, bookings, payment_events, shows, screens, theatre_members,
      theatres, cities, movies, sessions, email_otps, users RESTART IDENTITY CASCADE`);
  } else {
    const [{ n }] = (await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM cities`)) as unknown as [{ n: number }];
    if (n > 0) {
      console.log("Database already has data. Run with --reset to wipe and reseed (development only).");
      return;
    }
  }

  console.log("Fetching recent Indian releases from Wikidata…");
  let movies = await moviesFromWikidata().catch((e: unknown) => {
    console.warn(`Wikidata unavailable (${String(e)}).`);
    return [] as MovieSeed[];
  });
  if (!movies.some((m) => m.status === "now_showing")) {
    console.warn("No usable Wikidata movies: using built-in sample movies.");
    movies = SAMPLE_MOVIES;
  }
  const seen = new Set(movies.map((m) => m.title.toLowerCase()));
  movies.push(...extraMovies().filter((m) => !seen.has(m.title.toLowerCase())));
  // Re-attach posters saved earlier with `npm run posters` (files survive a --reset).
  for (const m of movies) m.posterUrl ??= posterUrlFor(m.slug);
  const movieRows = await db.insert(s.movies).values(movies).returning();
  const nowShowing = movieRows.filter((m) => m.status === "now_showing");

  const [mumbai] = await db
    .insert(s.cities)
    .values([
      { name: "Mumbai", slug: "mumbai", state: "Maharashtra" },
      { name: "Pune", slug: "pune", state: "Maharashtra" },
    ])
    .returning();

  const theatreRows = await db
    .insert(s.theatres)
    .values([
      { cityId: mumbai!.id, name: "Shree Talkies", slug: "shree-talkies-andheri-west", address: "Andheri West, Mumbai", status: "active", convenienceFeePaise: 2000 },
      { cityId: mumbai!.id, name: "Ratna Cinema", slug: "ratna-cinema-dadar", address: "Dadar, Mumbai", status: "active", convenienceFeePaise: 2000 },
      { cityId: mumbai!.id, name: "Anand Picture Palace", slug: "anand-picture-palace-borivali", address: "Borivali West, Mumbai", status: "active", convenienceFeePaise: 1500 },
    ])
    .returning();

  const big = buildLayout(
    [{ labels: "ABCD", type: "classic" }, { labels: "EFGH", type: "premium" }, { labels: "IJ", type: "recliner" }],
    14,
    [4, 10],
  );
  const small = buildLayout([{ labels: "ABCDEF", type: "classic" }, { labels: "GH", type: "premium" }], 12, [6]);
  const prices = { classic: 15000, premium: 22000, recliner: 35000 };

  const screenRows = await db
    .insert(s.screens)
    .values(
      theatreRows.flatMap((t, i) => [
        { theatreId: t.id, name: "Screen 1", layout: big, capacity: layoutSeatIds(big).length },
        ...(i < 2 ? [{ theatreId: t.id, name: "Screen 2", layout: small, capacity: layoutSeatIds(small).length }] : []),
      ]),
    )
    .returning();

  // 5 days × 4 slots per screen, rotating through now-showing movies.
  const slots: [number, number][] = [[10, 0], [13, 30], [17, 0], [20, 30]];
  const showValues: (typeof s.shows.$inferInsert)[] = [];
  let k = 0;
  for (let day = 0; day < 5; day++) {
    for (const scr of screenRows) {
      for (const [hh, mm] of slots) {
        const movie = nowShowing[k++ % nowShowing.length]!;
        const startsAt = istDate(day, hh, mm);
        if (startsAt.getTime() < Date.now()) continue;
        showValues.push({
          movieId: movie.id,
          screenId: scr.id,
          theatreId: scr.theatreId,
          startsAt,
          endsAt: new Date(startsAt.getTime() + movie.durationMin * 60_000),
          language: movie.languages[0]!,
          format: "2D",
          prices,
        });
      }
    }
  }
  await db.insert(s.shows).values(showValues);

  console.log(
    `Seeded: ${movieRows.length} movies, 2 cities, ${theatreRows.length} theatres, ` +
      `${screenRows.length} screens, ${showValues.length} shows.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
