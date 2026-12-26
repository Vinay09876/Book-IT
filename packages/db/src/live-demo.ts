/**
 * One clearly labelled demo theatre with a week of shows, so visitors can try the live site before
 * real theatres join. Run it again to add the next days (or to bring it back after pause-demo).
 * Never deletes anything. Only while Razorpay is in Test Mode: pause it before switching to live keys.
 *
 *   npm run db:live -- live-demo      (take it off again: npm run db:live -- pause-demo)
 */
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { demoScreens, istDate, LIVE_DEMO_THEATRE as demo } from "./demo-theatres";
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
const LANGUAGES = ["Telugu", "Hindi"];
const MAX_MOVIES = 6;

try {
  await db.transaction(async (tx) => {
    const [city] = await tx.select({ id: s.cities.id }).from(s.cities).where(eq(s.cities.slug, demo.citySlug));
    if (!city) throw new Error(`City "${demo.citySlug}" missing. Run npm run db:cities first.`);
    const movies = (await tx.select().from(s.movies).where(eq(s.movies.status, "now_showing")).orderBy(desc(s.movies.releaseDate), s.movies.id))
      .filter((m) => m.languages.some((l) => LANGUAGES.includes(l)))
      .slice(0, MAX_MOVIES);
    if (!movies.length) throw new Error("No now-showing Telugu or Hindi movies.");

    let [theatre] = await tx.select({ id: s.theatres.id }).from(s.theatres).where(eq(s.theatres.slug, demo.slug));
    if (theatre) {
      // Also puts the label back if someone edited it.
      await tx
        .update(s.theatres)
        .set({ name: demo.name, address: demo.address, status: "active", updatedAt: new Date() })
        .where(eq(s.theatres.id, theatre.id));
    } else {
      const { citySlug: _, screens, ...values } = demo;
      [theatre] = await tx.insert(s.theatres).values({ ...values, cityId: city.id, status: "active" }).returning({ id: s.theatres.id });
      await tx.insert(s.screens).values(demoScreens(theatre!.id, screens));
    }
    const [screen] = await tx.select({ id: s.screens.id }).from(s.screens).where(eq(s.screens.theatreId, theatre!.id)).orderBy(s.screens.name).limit(1);
    if (!screen) throw new Error("The demo theatre has no screen.");

    const values: (typeof s.shows.$inferInsert)[] = [];
    for (let day = 0; day < DAYS; day++) {
      const [existing] = await tx
        .select({ id: s.shows.id })
        .from(s.shows)
        .where(and(eq(s.shows.screenId, screen.id), gte(s.shows.startsAt, istDate(day, 0, 0)), lt(s.shows.startsAt, istDate(day + 1, 0, 0))))
        .limit(1);
      if (existing) continue; // this day already has a schedule
      SLOTS.forEach(([hh, mm], slot) => {
        const startsAt = istDate(day, hh, mm);
        if (startsAt.getTime() < Date.now()) return;
        const movie = movies[(day * SLOTS.length + slot) % movies.length]!;
        values.push({
          movieId: movie.id,
          screenId: screen.id,
          theatreId: theatre!.id,
          startsAt,
          endsAt: new Date(startsAt.getTime() + movie.durationMin * 60_000),
          language: movie.languages.find((l) => LANGUAGES.includes(l))!,
          format: "2D",
          prices: PRICES,
        });
      });
    }
    if (values.length) await tx.insert(s.shows).values(values);
    console.log(`"${demo.name}" is open in ${demo.citySlug}. Added ${values.length} shows (next ${DAYS} days, only on days that had none).`);
  });
} finally {
  await db.$client.end();
}
