/**
 * Add or update the city list (names + coordinates) from india-cities.ts.
 * Only inserts new cities and fills in coordinates; never deletes and never changes `is_active`.
 *
 *   npm run db:cities
 */
import { sql } from "drizzle-orm";
import { createDb } from "./index";
import { cityValues } from "./india-cities";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");
const db = createDb(process.env.DATABASE_URL);

try {
  const before = (await db.select({ id: s.cities.id }).from(s.cities)).length;
  await db
    .insert(s.cities)
    .values(cityValues())
    .onConflictDoUpdate({
      target: s.cities.slug,
      set: { latitude: sql`excluded.latitude`, longitude: sql`excluded.longitude`, state: sql`excluded.state` },
    });
  const after = (await db.select({ id: s.cities.id }).from(s.cities)).length;
  console.log(`Cities: ${after} in total (${after - before} new). Coordinates updated.`);
} finally {
  await db.$client.end();
}
