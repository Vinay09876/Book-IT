/**
 * Give a Book It account the admin role (approve theatres, manage the platform).
 * The person must have signed in once already.
 *
 *   npm run db:make-admin -- you@example.com
 */
import { sql } from "drizzle-orm";
import { createDb } from "./index";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");
const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("Usage: npm run db:make-admin -- you@example.com");
  process.exit(1);
}
const db = createDb(process.env.DATABASE_URL);
try {
  const rows = await db
    .update(s.users)
    .set({ role: "admin" })
    .where(sql`lower(${s.users.email}) = ${email}`)
    .returning({ email: s.users.email });
  console.log(rows.length ? `${rows[0]!.email} is now an admin.` : `No account for ${email}. Sign in on the site once, then run this again.`);
} finally {
  await db.$client.end();
}
