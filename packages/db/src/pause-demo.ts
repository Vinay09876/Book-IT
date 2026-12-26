/**
 * Take the sample theatres and the live demo theatre (demo-theatres.ts) off the site. Pauses them; deletes nothing, so existing
 * bookings and tickets keep working. Undo per theatre in Admin → Theatres.
 *
 *   npm run db:live -- pause-demo
 */
import { and, eq, inArray, notExists } from "drizzle-orm";
import { DEMO_THEATRES, LIVE_DEMO_THEATRE } from "./demo-theatres";
import { createDb } from "./index";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");
const db = createDb(process.env.DATABASE_URL);
try {
  const paused = await db
    .update(s.theatres)
    .set({ status: "suspended", updatedAt: new Date() })
    .where(
      and(
        inArray(s.theatres.slug, [...DEMO_THEATRES, LIVE_DEMO_THEATRE].map((t) => t.slug)),
        eq(s.theatres.status, "active"),
        // A theatre with an owner or staff is a real one, whatever its name.
        notExists(db.select().from(s.theatreMembers).where(eq(s.theatreMembers.theatreId, s.theatres.id))),
      ),
    )
    .returning({ name: s.theatres.name });
  console.log(`Paused ${paused.length} sample theatres${paused.length ? `: ${paused.map((t) => t.name).join(", ")}` : ""}.`);
} finally {
  await db.$client.end();
}
