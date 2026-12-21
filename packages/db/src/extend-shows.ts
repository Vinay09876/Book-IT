/**
 * Keep sample showtimes running: adds shows for the next DAYS days where a screen has none.
 * Never deletes anything (safe with real bookings). Until theatres schedule their own shows
 * in the partner panel (Phase 2), run it every few days:
 *
 *   npm run db:extend-shows
 */
import { and, eq, gte, lt } from "drizzle-orm";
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
  const screens = await db.select().from(s.screens);
  if (!movies.length || !screens.length) throw new Error("No now-showing movies or screens. Run npm run db:seed first.");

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
        const movie = movies[k++ % movies.length]!;
        values.push({
          movieId: movie.id,
          screenId: scr.id,
          theatreId: scr.theatreId,
          startsAt,
          endsAt: new Date(startsAt.getTime() + movie.durationMin * 60_000),
          language: movie.languages[0]!,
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
