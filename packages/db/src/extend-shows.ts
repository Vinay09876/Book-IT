/**
 * Keep sample showtimes running: adds shows for the next DAYS days where a screen has none.
 * Never deletes anything (safe with real bookings). Only touches the sample theatres in
 * demo-theatres.ts; real theatres schedule their own shows in the Partner Panel. Run it every few days:
 *
 *   npm run db:extend-shows
 */
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { DEMO_THEATRES } from "./demo-theatres";
import { createDb } from "./index";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");
const db = createDb(process.env.DATABASE_URL);

const DAYS = 7;
const SLOTS: [number, number][] = [[10, 0], [13, 30], [17, 0], [20, 30]];
const PRICES = { classic: 15000, premium: 22000, recliner: 35000 };

/** A UTC Date for a wall-clock time in India (UTC+5:30). */
function istDate(dayOffset: number, hh: number, mm: number): Date {
  const nowIst = new Date(Date.now() + 330 * 60_000);
  return new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + dayOffset, hh, mm) - 330 * 60_000);
}

async function main() {
  const movies = await db.select().from(s.movies).where(eq(s.movies.status, "now_showing"));
  const screens = await db
    .select({ id: s.screens.id, theatreId: s.screens.theatreId, state: s.cities.state })
    .from(s.screens)
    .innerJoin(s.theatres, eq(s.theatres.id, s.screens.theatreId))
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    // Only the sample theatres: real theatres schedule their own shows in the Partner Panel.
    .where(inArray(s.theatres.slug, DEMO_THEATRES.map((t) => t.slug)));
  if (!movies.length || !screens.length) throw new Error("No now-showing movies or screens. Run npm run db:seed first.");

  // In Telugu-speaking states, Telugu films get two slots out of three.
  const telugu = movies.filter((m) => m.languages.includes("Telugu"));
  const rest = movies.filter((m) => !m.languages.includes("Telugu"));
  const teluguMix = telugu.length && rest.length
    ? Array.from({ length: Math.max(telugu.length, rest.length) * 3 }, (_, i) =>
        i % 3 === 2 ? rest[Math.floor(i / 3) % rest.length]! : telugu[(i - Math.floor(i / 3)) % telugu.length]!,
      )
    : movies;
  const TELUGU_STATES = new Set(["Andhra Pradesh", "Telangana"]);

  const values: (typeof s.shows.$inferInsert)[] = [];
  let k = 0;
  for (let day = 0; day < DAYS; day++) {
    const dayStart = istDate(day, 0, 0);
    const dayEnd = istDate(day + 1, 0, 0);
    for (const scr of screens) {
      const existing = await db
        .select({ id: s.shows.id })
        .from(s.shows)
        .where(and(eq(s.shows.screenId, scr.id), gte(s.shows.startsAt, dayStart), lt(s.shows.startsAt, dayEnd)))
        .limit(1);
      if (existing.length) continue; // this screen already has a schedule that day
      for (const [hh, mm] of SLOTS) {
        const startsAt = istDate(day, hh, mm);
        if (startsAt.getTime() < Date.now()) continue;
        const pool = TELUGU_STATES.has(scr.state) ? teluguMix : movies;
        const movie = pool[k++ % pool.length]!;
        const language = TELUGU_STATES.has(scr.state) && movie.languages.includes("Telugu") ? "Telugu" : movie.languages[0]!;
        values.push({
          movieId: movie.id,
          screenId: scr.id,
          theatreId: scr.theatreId,
          startsAt,
          endsAt: new Date(startsAt.getTime() + movie.durationMin * 60_000),
          language,
          format: "2D",
          prices: PRICES,
        });
      }
    }
  }
  if (values.length) await db.insert(s.shows).values(values);
  console.log(`Added ${values.length} shows (next ${DAYS} days, only where a screen had none).`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
