/**
 * Booking + payment (PLAN.md §4).
 *
 *   POST /bookings                  { showId, holdId } → pending booking + Razorpay order
 *   POST /bookings/:id/verify       Checkout's success response → confirms the booking
 *   GET  /bookings/:id              the signed-in user's booking
 *   GET  /pay/:orderId              what the mobile app's payment page needs (no login: see below)
 *   POST /pay/:orderId/verify       same as /bookings/:id/verify, for that page
 *   POST /payments/razorpay/webhook Razorpay's server-to-server notice (production backup for /verify)
 *
 * A booking is confirmed only after a verified payment, and only if the Durable Object
 * turns the hold into sold seats AND the database accepts the seats (unique show+seat).
 * If either fails after payment, the payment is refunded automatically.
 */
import { Hono, type Context } from "hono";
import { and, desc, eq, inArray } from "drizzle-orm";
import { schema as s } from "@bookit/db";
import {
  createBookingSchema,
  effectivePrices,
  layoutSeatTypes,
  verifyPaymentSchema,
  type BookingDetails,
  type BookingSummary,
  type CheckoutOrder,
  type PayInfo,
} from "@bookit/shared";
import { withDb, type Db } from "../db";
import {
  createOrder,
  paymentFullyRefunded,
  razorpayConfigured,
  refundPayment,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from "../razorpay";
import { emailConfigured, sendRefundNotice, sendShowCancelled, sendTicket } from "../email";
import { seatsFor } from "../seats";
import { loadSessionUser } from "../session";
import type { AppEnv } from "../types";
import { bookableOnline, loadShow } from "./catalog";

export const bookings = new Hono<AppEnv>();

bookings.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

const TICKET_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
export function ticketCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => TICKET_ALPHABET[b % TICKET_ALPHABET.length]).join("");
}

// ---------- create ----------
bookings.post("/bookings", withDb, async (c) => {
  const db = c.get("db");
  // Money is involved: re-check the session in the database, not just the cookie signature.
  const user = await loadSessionUser(c, db);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  if (!razorpayConfigured(c.env)) return c.json({ error: "payments_unavailable" }, 503);

  const body = createBookingSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const { showId, holdId } = body.data;

  const hold = await seatsFor(c.env, showId).getHold(holdId, user.id);
  if (!hold) return c.json({ error: "hold_expired" }, 409);

  // Clicking "Pay" twice reuses the same order.
  const [existing] = await db
    .select()
    .from(s.bookings)
    .where(and(eq(s.bookings.holdId, holdId), eq(s.bookings.userId, user.id), eq(s.bookings.status, "pending")))
    .limit(1);

  const show = await loadShow(db, showId);
  if (!show) return c.json({ error: "not_found" }, 404);
  if (!bookableOnline(show)) return c.json({ error: "show_unavailable" }, 409);

  const types = layoutSeatTypes(show.screen.layout);
  // Demand pricing: the price is the one in force when the seats were held.
  const prices = effectivePrices(show.prices, show.demandPricing, hold.soldAtHold, types.size);
  const ticketAmountPaise = hold.seatIds.reduce((sum, id) => sum + (prices[types.get(id) ?? ""] ?? 0), 0);
  const convenienceFeePaise = show.theatre.convenienceFeePaise * hold.seatIds.length;
  const totalPaise = ticketAmountPaise + convenienceFeePaise;
  if (ticketAmountPaise <= 0) return c.json({ error: "invalid_price" }, 500);

  let bookingId: string;
  let orderId: string;
  if (existing?.paymentOrderId && existing.totalPaise === totalPaise) {
    bookingId = existing.id;
    orderId = existing.paymentOrderId;
  } else {
    bookingId = crypto.randomUUID();
    const order = await createOrder(c.env, {
      amountPaise: totalPaise,
      receipt: bookingId,
      notes: { bookingId, showId },
    });
    orderId = order.id;
    await db.insert(s.bookings).values({
      id: bookingId,
      userId: user.id,
      showId,
      seatIds: hold.seatIds,
      status: "pending",
      channel: "online",
      ticketAmountPaise,
      convenienceFeePaise,
      totalPaise,
      pricesPaid: prices,
      holdId,
      holdExpiresAt: new Date(hold.expiresAt),
      paymentProvider: "razorpay",
      paymentOrderId: orderId,
      customerEmail: user.email,
      customerName: user.name,
    });
  }

  return c.json({
    bookingId,
    orderId,
    keyId: c.env.RAZORPAY_KEY_ID!,
    amountPaise: totalPaise,
    currency: "INR",
    ticketAmountPaise,
    convenienceFeePaise,
    expiresAt: hold.expiresAt,
    prefill: { name: user.name, email: user.email },
  } satisfies CheckoutOrder);
});

// ---------- confirm (shared by /verify and the webhook) ----------
export class ShowCancelled extends Error {}

type ConfirmResult = { status: "confirmed" } | { status: "refunded" | "failed" | "not_found" | "invalid"; reason?: string };

async function confirmBooking(c: Context<AppEnv>, db: Db, orderId: string, paymentId: string): Promise<ConfirmResult> {
  const [b] = await db.select().from(s.bookings).where(eq(s.bookings.paymentOrderId, orderId)).limit(1);
  if (!b) return { status: "not_found" };
  if (b.status === "confirmed") return { status: "confirmed" };
  if (b.status !== "pending" && b.status !== "expired") return { status: "invalid", reason: b.status };

  const lose = async (reason: string): Promise<ConfirmResult> => {
    // Razorpay refuses a second refund: an earlier try may have refunded but crashed before saving it.
    const refunded =
      (await refundPayment(c.env, paymentId, { bookingId: b.id, reason })) || (await paymentFullyRefunded(c.env, paymentId));
    await db
      .update(s.bookings)
      .set({ status: refunded ? "refunded" : "failed", paymentId, cancelledAt: new Date() })
      .where(eq(s.bookings.id, b.id));
    if (refunded) await emailRefund(c, db, b.id, reason);
    return { status: refunded ? "refunded" : "failed", reason };
  };

  // 1. Seats: the Durable Object is the single place that decides who gets a seat.
  const seats = await seatsFor(c.env, b.showId).confirm(b.holdId!, b.seatIds);
  if (!seats.ok) return lose("seats_taken");

  // 2. Database: booked_seats has a unique (show, seat) key, the final guard against double selling.
  const show = await loadShow(db, b.showId);
  const types = show ? layoutSeatTypes(show.screen.layout) : new Map<string, string>();
  let confirmedNow = false;
  try {
    await db.transaction(async (tx) => {
      const [locked] = await tx.select({ status: s.bookings.status }).from(s.bookings).where(eq(s.bookings.id, b.id)).for("update");
      if (locked?.status === "confirmed") return; // confirmed concurrently by the other path
      // The theatre may have cancelled the show while this customer was paying. The share lock
      // makes a cancel wait for us (and us for it), so a ticket is never sold for a cancelled show.
      const [sh] = await tx.select({ status: s.shows.status }).from(s.shows).where(eq(s.shows.id, b.showId)).for("share");
      if (sh?.status !== "scheduled") throw new ShowCancelled();
      await tx.insert(s.bookedSeats).values(
        b.seatIds.map((seatId) => {
          const seatType = types.get(seatId) ?? "unknown";
          return { showId: b.showId, seatId, bookingId: b.id, seatType, pricePaise: (b.pricesPaid ?? show?.prices)?.[seatType] ?? 0 };
        }),
      );
      await tx
        .update(s.bookings)
        .set({ status: "confirmed", paymentId, ticketCode: ticketCode(), confirmedAt: new Date() })
        .where(eq(s.bookings.id, b.id));
      confirmedNow = true;
    });
  } catch (e) {
    if (e instanceof ShowCancelled) return lose("show_cancelled");
    if ((e as { code?: string }).code === "23505" || (e as { cause?: { code?: string } }).cause?.code === "23505") {
      console.error("Seat already in booked_seats, refunding", b.id);
      return lose("seats_taken");
    }
    throw e;
  }
  // Only the path that actually confirmed it sends the ticket, so it goes out exactly once.
  if (confirmedNow) await emailTicket(c, db, b.id);
  return { status: "confirmed" };
}

const bookingUrl = (c: Context<AppEnv>, bookingId: string) =>
  `${c.env.WEB_ORIGINS.split(",")[0]!.trim()}/bookings/${bookingId}`;

/**
 * Email the ticket. The details are read now (the database connection closes with the
 * request); the email itself is sent after the response, so payment isn't slowed down.
 * An email failure never affects the booking: the ticket is always in "My bookings".
 */
async function emailTicket(c: Context<AppEnv>, db: Db, bookingId: string) {
  if (!emailConfigured(c.env)) return;
  try {
    const [r] = await db
      .select({
        b: s.bookings,
        user: { email: s.users.email, name: s.users.name },
        show: { startsAt: s.shows.startsAt, language: s.shows.language, format: s.shows.format },
        movie: { title: s.movies.title, certificate: s.movies.certificate },
        theatre: { name: s.theatres.name, address: s.theatres.address },
        screen: { name: s.screens.name },
      })
      .from(s.bookings)
      .innerJoin(s.users, eq(s.users.id, s.bookings.userId))
      .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
      .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
      .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
      .innerJoin(s.screens, eq(s.screens.id, s.shows.screenId))
      .where(eq(s.bookings.id, bookingId))
      .limit(1);
    if (!r?.b.ticketCode) return;
    c.executionCtx.waitUntil(
      sendTicket(c.env, {
        to: r.user.email,
        name: r.user.name,
        bookingUrl: bookingUrl(c, bookingId),
        ticketCode: r.b.ticketCode,
        movieTitle: r.movie.title,
        certificate: r.movie.certificate,
        language: r.show.language,
        format: r.show.format,
        startsAt: r.show.startsAt,
        theatreName: r.theatre.name,
        theatreAddress: r.theatre.address,
        screenName: r.screen.name,
        seatIds: r.b.seatIds,
        ticketAmountPaise: r.b.ticketAmountPaise,
        convenienceFeePaise: r.b.convenienceFeePaise,
        totalPaise: r.b.totalPaise,
      }).catch((e) => console.error("Ticket email failed", bookingId, e)),
    );
  } catch (e) {
    console.error("Ticket email: could not load booking", bookingId, e);
  }
}

async function emailRefund(c: Context<AppEnv>, db: Db, bookingId: string, reason: string) {
  if (!emailConfigured(c.env)) return;
  try {
    const [r] = await db
      .select({
        email: s.users.email,
        title: s.movies.title,
        totalPaise: s.bookings.totalPaise,
        theatreName: s.theatres.name,
        startsAt: s.shows.startsAt,
      })
      .from(s.bookings)
      .innerJoin(s.users, eq(s.users.id, s.bookings.userId))
      .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
      .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
      .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
      .where(eq(s.bookings.id, bookingId))
      .limit(1);
    if (!r) return;
    const url = bookingUrl(c, bookingId);
    c.executionCtx.waitUntil(
      (reason === "show_cancelled"
        ? sendShowCancelled(c.env, { to: r.email, movieTitle: r.title, theatreName: r.theatreName, startsAt: r.startsAt, totalPaise: r.totalPaise, bookingUrl: url })
        : sendRefundNotice(c.env, r.email, r.title, r.totalPaise, url)
      ).catch((e) => console.error("Refund email failed", bookingId, e)),
    );
  } catch (e) {
    console.error("Refund email: could not load booking", bookingId, e);
  }
}

bookings.post("/bookings/:id/verify", withDb, async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  if (!razorpayConfigured(c.env)) return c.json({ error: "payments_unavailable" }, 503);
  const body = verifyPaymentSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body" }, 400);
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body.data;

  if (!(await verifyPaymentSignature(c.env, orderId, paymentId, signature))) return c.json({ error: "bad_signature" }, 400);

  const db = c.get("db");
  const [b] = await db
    .select({ id: s.bookings.id, userId: s.bookings.userId })
    .from(s.bookings)
    .where(eq(s.bookings.paymentOrderId, orderId))
    .limit(1);
  if (!b || b.id !== c.req.param("id") || b.userId !== userId) return c.json({ error: "not_found" }, 404);

  const result = await confirmBooking(c, db, orderId, paymentId);
  return c.json({ bookingId: b.id, ...result }, result.status === "confirmed" ? 200 : 409);
});

// ---------- payment page for the mobile app ----------
// The app opens the website's /pay/:orderId in the phone's browser, which has no login of its own.
// So these two need none: the order id is random and known only to the buyer, the answer has nothing
// personal, and only a payment signed by Razorpay can confirm anything (as with the webhook).
const ORDER_ID = /^order_[A-Za-z0-9_-]{1,60}$/;

bookings.get("/pay/:orderId", withDb, async (c) => {
  if (!razorpayConfigured(c.env)) return c.json({ error: "payments_unavailable" }, 503);
  const orderId = c.req.param("orderId");
  if (!ORDER_ID.test(orderId)) return c.json({ error: "not_found" }, 404);
  const [r] = await c
    .get("db")
    .select({
      id: s.bookings.id,
      status: s.bookings.status,
      totalPaise: s.bookings.totalPaise,
      holdExpiresAt: s.bookings.holdExpiresAt,
      title: s.movies.title,
      theatre: s.theatres.name,
    })
    .from(s.bookings)
    .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
    .where(eq(s.bookings.paymentOrderId, orderId))
    .limit(1);
  if (!r) return c.json({ error: "not_found" }, 404);
  const expiresAt = r.holdExpiresAt?.getTime() ?? 0;
  return c.json({
    state: r.status === "confirmed" ? "paid" : r.status === "pending" && expiresAt > Date.now() ? "open" : "closed",
    bookingId: r.id,
    keyId: c.env.RAZORPAY_KEY_ID!,
    amountPaise: r.totalPaise,
    expiresAt,
    description: `${r.title} · ${r.theatre}`,
  } satisfies PayInfo);
});

bookings.post("/pay/:orderId/verify", withDb, async (c) => {
  if (!razorpayConfigured(c.env)) return c.json({ error: "payments_unavailable" }, 503);
  const body = verifyPaymentSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body" }, 400);
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body.data;
  if (orderId !== c.req.param("orderId") || !(await verifyPaymentSignature(c.env, orderId, paymentId, signature)))
    return c.json({ error: "bad_signature" }, 400);
  const result = await confirmBooking(c, c.get("db"), orderId, paymentId);
  if (result.status === "not_found") return c.json({ error: "not_found" }, 404);
  return c.json(result, result.status === "confirmed" ? 200 : 409);
});

// ---------- webhook ----------
bookings.post("/payments/razorpay/webhook", withDb, async (c) => {
  if (!c.env.RAZORPAY_WEBHOOK_SECRET || !razorpayConfigured(c.env)) return c.json({ error: "not_configured" }, 503);
  const raw = await c.req.text();
  const signature = c.req.header("x-razorpay-signature") ?? "";
  if (!(await verifyWebhookSignature(c.env, raw, signature))) return c.json({ error: "bad_signature" }, 400);

  const event = JSON.parse(raw) as {
    event: string;
    payload: { payment?: { entity: { id: string; order_id: string } } };
  };
  const eventId = c.req.header("x-razorpay-event-id") ?? `${event.event}:${event.payload.payment?.entity.id ?? crypto.randomUUID()}`;
  const db = c.get("db");

  // Idempotent: Razorpay may deliver the same event more than once. Only a fully processed event is
  // skipped: if an earlier try crashed (processedAt still empty), Razorpay's retry must finish the job.
  // Running confirmBooking twice is safe.
  await db
    .insert(s.paymentEvents)
    .values({ provider: "razorpay", eventId, type: event.event, payload: event })
    .onConflictDoNothing();
  const [saved] = await db
    .select({ processedAt: s.paymentEvents.processedAt })
    .from(s.paymentEvents)
    .where(eq(s.paymentEvents.eventId, eventId))
    .limit(1);
  if (saved?.processedAt) return c.json({ ok: true, duplicate: true });

  const payment = event.payload.payment?.entity;
  if ((event.event === "payment.captured" || event.event === "order.paid") && payment?.order_id)
    await confirmBooking(c, db, payment.order_id, payment.id);

  await db.update(s.paymentEvents).set({ processedAt: new Date() }).where(eq(s.paymentEvents.eventId, eventId));
  return c.json({ ok: true });
});

// ---------- read ----------
/** The user's bookings. Unpaid attempts (pending/expired) are left out: they were never tickets. */
bookings.get("/bookings", withDb, async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const rows = await c
    .get("db")
    .select({
      id: s.bookings.id,
      status: s.bookings.status,
      ticketCode: s.bookings.ticketCode,
      seatIds: s.bookings.seatIds,
      totalPaise: s.bookings.totalPaise,
      show: { startsAt: s.shows.startsAt, language: s.shows.language, format: s.shows.format },
      movie: { title: s.movies.title, slug: s.movies.slug, posterUrl: s.movies.posterUrl },
      theatre: { name: s.theatres.name },
    })
    .from(s.bookings)
    .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
    .where(and(eq(s.bookings.userId, userId), inArray(s.bookings.status, ["confirmed", "refunded", "failed", "cancelled"])))
    .orderBy(desc(s.shows.startsAt))
    .limit(100);
  return c.json({
    bookings: rows.map(
      (r): BookingSummary => ({ ...r, seatIds: [...r.seatIds].sort(), show: { ...r.show, startsAt: r.show.startsAt.toISOString() } }),
    ),
  });
});


bookings.get("/bookings/:id", withDb, async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ error: "not_found" }, 404);

  const [row] = await c
    .get("db")
    .select({
      b: s.bookings,
      show: {
        id: s.shows.id,
        startsAt: s.shows.startsAt,
        language: s.shows.language,
        format: s.shows.format,
        screen: s.screens.name,
        status: s.shows.status,
      },
      movie: { title: s.movies.title, slug: s.movies.slug, certificate: s.movies.certificate, posterUrl: s.movies.posterUrl },
      theatre: { name: s.theatres.name, address: s.theatres.address },
      city: { name: s.cities.name, slug: s.cities.slug },
    })
    .from(s.bookings)
    .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
    .innerJoin(s.screens, eq(s.screens.id, s.shows.screenId))
    .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
    .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .where(and(eq(s.bookings.id, id), eq(s.bookings.userId, userId)))
    .limit(1);
  if (!row) return c.json({ error: "not_found" }, 404);

  const { b } = row;
  // A pending booking whose hold ran out is shown as expired.
  const status = b.status === "pending" && b.holdExpiresAt && b.holdExpiresAt.getTime() < Date.now() ? "expired" : b.status;
  return c.json({
    id: b.id,
    status,
    ticketCode: b.ticketCode,
    seatIds: [...b.seatIds].sort(),
    ticketAmountPaise: b.ticketAmountPaise,
    convenienceFeePaise: b.convenienceFeePaise,
    totalPaise: b.totalPaise,
    paymentId: b.paymentId,
    confirmedAt: b.confirmedAt?.toISOString() ?? null,
    createdAt: b.createdAt.toISOString(),
    show: { ...row.show, startsAt: row.show.startsAt.toISOString() },
    movie: row.movie,
    theatre: row.theatre,
    city: row.city,
  } satisfies BookingDetails);
});
