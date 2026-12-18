/**
 * Demo data for development: cities, theatres, screens, movies, a week of shows.
 *
 *   npm run db:seed            # refuses if data already exists
 *   npm run db:seed -- --reset # wipes ALL tables first (development only!)
 *
 * Movies come from TMDB when TMDB_TOKEN is set in packages/db/.env, otherwise built-in samples.
 * Theatres are fictional placeholders until real partners are onboarded.
 */
import { sql } from "drizzle-orm";
import {
  CERTIFICATES,
  layoutSeatIds,
  seatLayoutSchema,
  type Certificate,
  type SeatLayout,
} from "@bookit/shared";
import { createDb } from "./index";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}

const DATABASE_URL = process.env.DATABASE_URL;
const TMDB_TOKEN = process.env.TMDB_TOKEN;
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

const LANG: Record<string, string> = {
  hi: "Hindi", en: "English", te: "Telugu", ta: "Tamil", ml: "Malayalam", kn: "Kannada",
  mr: "Marathi", bn: "Bengali", pa: "Punjabi", gu: "Gujarati", ja: "Japanese", ko: "Korean",
};

type MovieSeed = Omit<typeof s.movies.$inferInsert, "id" | "createdAt" | "updatedAt">;

// ---------- movies ----------
async function tmdb<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.themoviedb.org/3${path}`, {
    headers: { Authorization: `Bearer ${TMDB_TOKEN}`, accept: "application/json" },
  });
  if (!res.ok) throw new Error(`TMDB ${path} -> ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

interface TmdbList { results: { id: number }[] }
interface TmdbMovie {
  id: number; title: string; overview: string; runtime: number | null; release_date: string;
  poster_path: string | null; backdrop_path: string | null; original_language: string;
  spoken_languages: { iso_639_1: string }[]; genres: { name: string }[];
  release_dates?: { results: { iso_3166_1: string; release_dates: { certification: string }[] }[] };
  videos?: { results: { site: string; type: string; key: string }[] };
  credits?: { cast: { name: string; character: string; profile_path: string | null }[] };
}

async function moviesFromTmdb(): Promise<MovieSeed[]> {
  const img = (p: string | null, size: string) => (p ? `https://image.tmdb.org/t/p/${size}${p}` : null);
  const lists = [
    { path: "/movie/now_playing?region=IN&language=en-IN&page=1", status: "now_showing" as const, take: 8 },
    { path: "/movie/upcoming?region=IN&language=en-IN&page=1", status: "coming_soon" as const, take: 4 },
  ];
  const out: MovieSeed[] = [];
  const seen = new Set<number>();
  for (const l of lists) {
    const ids = (await tmdb<TmdbList>(l.path)).results.map((r) => r.id).filter((id) => !seen.has(id));
    for (const id of ids.slice(0, l.take)) {
      seen.add(id);
      const m = await tmdb<TmdbMovie>(`/movie/${id}?append_to_response=release_dates,videos,credits&language=en-IN`);
      const rawCert = m.release_dates?.results
        .find((r) => r.iso_3166_1 === "IN")
        ?.release_dates.find((d) => d.certification)?.certification.replace(/\s+/g, "");
      const certificate = CERTIFICATES.includes(rawCert as Certificate) ? (rawCert as Certificate) : null;
      const languages = [
        ...new Set([m.original_language, ...m.spoken_languages.map((x) => x.iso_639_1)].map((c) => LANG[c]).filter(Boolean)),
      ] as string[];
      const trailer = m.videos?.results.find((v) => v.site === "YouTube" && v.type === "Trailer");
      out.push({
        title: m.title,
        slug: `${slugify(m.title)}-${m.id}`,
        synopsis: m.overview || null,
        durationMin: m.runtime || 120,
        languages: languages.length ? languages.slice(0, 3) : ["English"],
        genres: m.genres.map((g) => g.name),
        cast: (m.credits?.cast ?? []).slice(0, 8).map((c) => ({
          name: c.name,
          role: c.character || undefined,
          photoUrl: img(c.profile_path, "w185") ?? undefined,
        })),
        certificate,
        releaseDate: m.release_date || null,
        posterUrl: img(m.poster_path, "w500"),
        backdropUrl: img(m.backdrop_path, "w1280"),
        trailerUrl: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
        tmdbId: m.id,
        status: l.status,
      });
    }
  }
  return out;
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

  console.log(TMDB_TOKEN ? "Fetching movies from TMDB…" : "No TMDB_TOKEN: using sample movies.");
  const movieRows = await db.insert(s.movies).values(TMDB_TOKEN ? await moviesFromTmdb() : SAMPLE_MOVIES).returning();
  const nowShowing = movieRows.filter((m) => m.status === "now_showing");

  const [indore] = await db
    .insert(s.cities)
    .values([
      { name: "Indore", slug: "indore", state: "Madhya Pradesh" },
      { name: "Bhopal", slug: "bhopal", state: "Madhya Pradesh" },
    ])
    .returning();

  const theatreRows = await db
    .insert(s.theatres)
    .values([
      { cityId: indore!.id, name: "Shree Talkies", slug: "shree-talkies-vijay-nagar", address: "Vijay Nagar, Indore", status: "active", convenienceFeePaise: 2000 },
      { cityId: indore!.id, name: "Ratna Cinema", slug: "ratna-cinema-rajwada", address: "Rajwada, Indore", status: "active", convenienceFeePaise: 2000 },
      { cityId: indore!.id, name: "Anand Picture Palace", slug: "anand-picture-palace-palasia", address: "Palasia, Indore", status: "active", convenienceFeePaise: 1500 },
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
