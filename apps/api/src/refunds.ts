/**
 * Refunds for shows a theatre cancelled after customers had booked.
 *
 * Cancelling marks the show's confirmed bookings "cancelled" (refund owed) in one transaction.
 * This sends the refunds a few at a time: each one is a Razorpay call plus an email, and a
 * Worker may make only 50 outside calls per request. The Partner Panel keeps asking until
 * none are left, and the hourly job finishes any the panel didn't (closed tab, Razorpay down).
 *
 * Safe to run twice at once: a refund Razorpay already made is detected, and only the run
 * that moves a booking from "cancelled" to "refunded" sends the email.
 */
import { and, asc, count, eq, isNotNull } from "drizzle-orm";
import { schema as s } from "@bookit/db";
import { REFUND_BATCH } from "@bookit/shared";
import type { Db } from "./db";
import { emailConfigured, sendShowCancelled } from "./email";
import { paymentFullyRefunded, razorpayConfigured, refundPayment } from "./razorpay";
import type { Bindings } from "./types";

export async function refundCancelledBookings(env: Bindings, db: Db, opts: { showId?: string; limit?: number } = {}) {
  const owed = and(
    eq(s.bookings.status, "cancelled"),
    isNotNull(s.bookings.paymentId),
    opts.showId ? eq(s.bookings.showId, opts.showId) : undefined,
  );
  let refunded = 0;
  if (razorpayConfigured(env)) {
    const rows = await db
      .select({
        id: s.bookings.id,
        paymentId: s.bookings.paymentId,
        totalPaise: s.bookings.totalPaise,
        email: s.bookings.customerEmail,
        userEmail: s.users.email,
        movieTitle: s.movies.title,
        theatreName: s.theatres.name,
        startsAt: s.shows.startsAt,
      })
      .from(s.bookings)
      .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
      .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
      .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
      .leftJoin(s.users, eq(s.users.id, s.bookings.userId))
      .where(owed)
      // Oldest first; a refund that failed is touched (updatedAt), so it moves behind the others.
      .orderBy(asc(s.bookings.updatedAt))
      .limit(opts.limit ?? REFUND_BATCH);

    const origin = env.WEB_ORIGINS.split(",")[0]!.trim();
    for (const r of rows) {
      const notes = { bookingId: r.id, reason: "show_cancelled" };
      const ok = (await refundPayment(env, r.paymentId!, notes)) || (await paymentFullyRefunded(env, r.paymentId!));
      if (!ok) {
        console.error("Show-cancel refund failed, will retry", r.id);
        await db.update(s.bookings).set({ updatedAt: new Date() }).where(eq(s.bookings.id, r.id));
        continue;
      }
      const [moved] = await db
        .update(s.bookings)
        .set({ status: "refunded" })
        .where(and(eq(s.bookings.id, r.id), eq(s.bookings.status, "cancelled")))
        .returning({ id: s.bookings.id });
      if (!moved) continue; // another run got there first
      refunded++;
      const to = r.email ?? r.userEmail;
      if (to && emailConfigured(env))
        await sendShowCancelled(env, {
          to,
          movieTitle: r.movieTitle,
          theatreName: r.theatreName,
          startsAt: r.startsAt,
          totalPaise: r.totalPaise,
          bookingUrl: `${origin}/bookings/${r.id}`,
        }).catch((e) => console.error("Show-cancel email failed", r.id, e));
    }
  }
  const [left] = await db.select({ n: count() }).from(s.bookings).where(owed);
  return { refunded, remaining: left?.n ?? 0 };
}
