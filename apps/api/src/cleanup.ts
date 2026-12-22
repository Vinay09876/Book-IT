/**
 * Hourly housekeeping (Cloudflare cron trigger, free): mark unpaid bookings as expired and
 * delete old login codes and sessions. Seats themselves are freed by the Durable Object
 * after 8 minutes; this only tidies the database so reports stay accurate.
 */
import { and, eq, lt } from "drizzle-orm";
import { createDb, schema as s } from "@bookit/db";
import type { Bindings } from "./types";

/** Unpaid bookings become "expired" this long after their seat hold ends. The gap leaves time
 * for a late Razorpay webhook; confirmBooking still accepts an expired booking (or refunds). */
const GRACE_MS = 30 * 60_000;

export async function cleanup(env: Bindings) {
  const url =
    env.ENVIRONMENT === "development" && env.DATABASE_URL ? env.DATABASE_URL : (env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL);
  if (!url) return;
  const db = createDb(url);
  try {
    const now = Date.now();
    const expired = await db
      .update(s.bookings)
      .set({ status: "expired" })
      .where(and(eq(s.bookings.status, "pending"), lt(s.bookings.holdExpiresAt, new Date(now - GRACE_MS))))
      .returning({ id: s.bookings.id });
    const otps = await db.delete(s.emailOtps).where(lt(s.emailOtps.expiresAt, new Date(now - 86_400_000))).returning({ id: s.emailOtps.id });
    const sessions = await db.delete(s.sessions).where(lt(s.sessions.expiresAt, new Date(now))).returning({ id: s.sessions.id });
    console.log(`cleanup: ${expired.length} bookings expired, ${otps.length} login codes and ${sessions.length} sessions deleted`);
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}
