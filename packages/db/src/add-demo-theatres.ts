/**
 * Add the sample theatres from demo-theatres.ts that aren't in the database yet (matched by
 * slug), with their screens. Never deletes or changes anything. Then run
 * `npm run db:extend-shows` to give the new screens showtimes.
 *
 *   npm run db:demo-theatres
 */
import { inArray } from "drizzle-orm";
import { DEMO_THEATRES, demoScreens } from "./demo-theatres";
import { createDb } from "./index";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");
const db = createDb(process.env.DATABASE_URL);

try {
  const existing = new Set(
    (await db.select({ slug: s.theatres.slug }).from(s.theatres).where(inArray(s.theatres.slug, DEMO_THEATRES.map((t) => t.slug)))).map((r) => r.slug),
  );
  const todo = DEMO_THEATRES.filter((t) => !existing.has(t.slug));
  const cities = await db.select({ id: s.cities.id, slug: s.cities.slug }).from(s.cities);
  const cityId = new Map(cities.map((c) => [c.slug, c.id]));
  let screens = 0;
  for (const t of todo) {
    const id = cityId.get(t.citySlug);
    if (!id) throw new Error(`City "${t.citySlug}" missing. Run npm run db:cities first.`);
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(s.theatres)
        .values({ cityId: id, name: t.name, slug: t.slug, address: t.address, status: "active", convenienceFeePaise: t.convenienceFeePaise })
        .returning({ id: s.theatres.id });
      await tx.insert(s.screens).values(demoScreens(row!.id, t.screens));
    });
    screens += t.screens;
    console.log(`+ ${t.name} (${t.citySlug})`);
  }
  console.log(`Added ${todo.length} theatres, ${screens} screens. Now run: npm run db:extend-shows`);
} finally {
  await db.$client.end();
}
