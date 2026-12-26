/**
 * API tests. App login, app payment page, movie lists, paused theatres, and the Razorpay webhook: a paid booking must end as a ticket or a refund, even if we crash part-way.
 * Runs the real route against an in-memory Postgres (PGlite) and a fake Razorpay server.
 * Never touches the test or live database. Run: npm test
 */
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { createDb } from "@bookit/db";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { Hono } from "hono";
import { auth } from "../src/routes/auth";
import { bookings } from "../src/routes/bookings";
import { readSession } from "../src/session";
import { indiaToday } from "@bookit/shared";
import { withDb } from "../src/db";
import { bookableOnline, catalog, loadShow } from "../src/routes/catalog";
import type { AppEnv } from "../src/types";

const SECRET = "test-webhook-secret";
const LAYOUT = {
  seatTypes: [{ key: "classic", label: "Classic" }],
  rows: [{ label: "A", cells: ["A1", "A2", "A3"].map((id) => ({ id, type: "classic" })) }],
};

let pg: PGlite;
let socket: PGLiteSocketServer;
let env: Record<string, unknown>;
let showId: string;

// Fake Razorpay: remembers refunds, and like the real one refuses to refund a payment twice.
const refunded = new Set<string>();
const razorpay = createServer((req, res) => {
  const [, id, action] = /\/payments\/([^/]+)(\/refund)?$/.exec(req.url ?? "") ?? [];
  const reply = (code: number, body: object) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (!id) return reply(404, {});
  if (!action) return reply(200, { amount: 15000, amount_refunded: refunded.has(id) ? 15000 : 0 });
  if (refunded.has(id)) return reply(400, { error: "already refunded" });
  refunded.add(id);
  reply(200, {});
});

// Stand-in for the ShowSeats Durable Object.
let confirmSeats: () => Promise<{ ok: true } | { ok: false; conflict: string[] }>;

const app = new Hono<AppEnv>();
app.use("*", readSession);
app.route("/auth", auth);
app.route("/", bookings);
app.onError((_e, c) => c.json({ error: "internal_error" }, 500));

async function webhook(orderId: string, paymentId: string, eventId: string, secret = SECRET) {
  const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: paymentId, order_id: orderId } } } });
  const pending: Promise<unknown>[] = [];
  const res = await app.request(
    "/payments/razorpay/webhook",
    {
      method: "POST",
      body,
      headers: {
        "x-razorpay-signature": createHmac("sha256", secret).update(body).digest("hex"),
        "x-razorpay-event-id": eventId,
      },
    },
    env,
    { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {} } as never,
  );
  await Promise.all(pending);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

/** A request to the API; waits for its background work too. */
async function call(path: string, init: RequestInit = {}) {
  const pending: Promise<unknown>[] = [];
  const res = await app.request(path, init, env, { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {} } as never);
  await Promise.all(pending);
  return { status: res.status, cookie: res.headers.get("set-cookie"), body: (await res.json()) as Record<string, any> };
}
const post = (path: string, body: object) => call(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

async function newBooking() {
  const id = randomUUID();
  const orderId = `order_${id}`;
  await pg.query(
    `INSERT INTO bookings (id, show_id, seat_ids, status, ticket_amount_paise, convenience_fee_paise, total_paise, hold_id, payment_order_id)
     VALUES ($1, $2, '{A1}', 'pending', 15000, 0, 15000, $3, $4)`,
    [id, showId, randomUUID(), orderId],
  );
  return { id, orderId, paymentId: `pay_${id}`, eventId: `evt_${id}` };
}

const one = async (sql: string, params: unknown[]) => (await pg.query<Record<string, unknown>>(sql, params)).rows[0]!;
const statusOf = async (id: string) => (await one("SELECT status FROM bookings WHERE id = $1", [id])).status;
const isProcessed = async (eventId: string) =>
  (await one("SELECT processed_at IS NOT NULL AS done FROM payment_events WHERE event_id = $1", [eventId])).done;

before(async () => {
  pg = await PGlite.create();
  const dir = new URL("../../../packages/db/migrations/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await pg.exec(readFileSync(new URL(f, dir), "utf8"));

  const id = async (sql: string, params: unknown[] = []) => (await one(`${sql} RETURNING id`, params)).id as string;
  const city = await id("INSERT INTO cities (name, slug, state) VALUES ('C', 'c', 'S')");
  const theatre = await id("INSERT INTO theatres (city_id, name, slug, address, status) VALUES ($1, 'T', 't', 'addr', 'active')", [city]);
  const screen = await id("INSERT INTO screens (theatre_id, name, layout, capacity) VALUES ($1, 'S1', $2, 3)", [theatre, LAYOUT]);
  const movie = await id("INSERT INTO movies (title, slug, duration_min, languages) VALUES ('M', 'm', 120, '{Hindi}')");
  showId = await id(
    `INSERT INTO shows (movie_id, screen_id, theatre_id, starts_at, ends_at, language, prices)
     VALUES ($1, $2, $3, now() + interval '1 day', now() + interval '1 day 2 hours', 'Hindi', '{"classic": 15000}')`,
    [movie, screen, theatre],
  );

  socket = new PGLiteSocketServer({ db: pg, port: 0, host: "127.0.0.1" });
  await socket.start();
  await new Promise<void>((r) => razorpay.listen(0, "127.0.0.1", r));
  env = {
    ENVIRONMENT: "development",
    AUTH_SECRET: "test-auth-secret-of-at-least-32-characters",
    DATABASE_URL: `postgres://postgres:postgres@${socket.getServerConn()}/postgres`,
    WEB_ORIGINS: "http://localhost:3100",
    RAZORPAY_KEY_ID: "rzp_test_x",
    RAZORPAY_KEY_SECRET: "x",
    RAZORPAY_WEBHOOK_SECRET: SECRET,
    RAZORPAY_API_URL: `http://127.0.0.1:${(razorpay.address() as AddressInfo).port}`,
    SHOW_SEATS: { getByName: () => ({ confirm: () => confirmSeats() }) },
  };
});

after(async () => {
  razorpay.close();
  await socket?.stop();
  await pg?.close();
});

beforeEach(async () => {
  confirmSeats = async () => ({ ok: true });
  await pg.exec("DELETE FROM booked_seats; DELETE FROM bookings; DELETE FROM payment_events;");
});

test("a paid booking is confirmed, and a repeated event changes nothing", async () => {
  const b = await newBooking();
  assert.equal((await webhook(b.orderId, b.paymentId, b.eventId)).status, 200);
  const first = await one("SELECT status, ticket_code FROM bookings WHERE id = $1", [b.id]);
  assert.equal(first.status, "confirmed");
  assert.ok(first.ticket_code);

  assert.deepEqual((await webhook(b.orderId, b.paymentId, b.eventId)).body, { ok: true, duplicate: true });
  assert.deepEqual(await one("SELECT status, ticket_code FROM bookings WHERE id = $1", [b.id]), first);
});

test("if confirming crashes, Razorpay's retry of the same event confirms the booking", async () => {
  const b = await newBooking();
  confirmSeats = async () => {
    throw new Error("crash");
  };
  assert.equal((await webhook(b.orderId, b.paymentId, b.eventId)).status, 500); // Razorpay retries on 5xx
  assert.equal(await isProcessed(b.eventId), false);

  confirmSeats = async () => ({ ok: true });
  assert.equal((await webhook(b.orderId, b.paymentId, b.eventId)).status, 200);
  assert.equal(await statusOf(b.id), "confirmed");
  assert.equal(await isProcessed(b.eventId), true);
});

test("lost seats are refunded", async () => {
  const b = await newBooking();
  confirmSeats = async () => ({ ok: false, conflict: ["A1"] });
  assert.equal((await webhook(b.orderId, b.paymentId, b.eventId)).status, 200);
  assert.equal(await statusOf(b.id), "refunded");
  assert.ok(refunded.has(b.paymentId));
});

test("a retry after the refund went through records it as refunded, not failed", async () => {
  const b = await newBooking();
  confirmSeats = async () => ({ ok: false, conflict: ["A1"] });
  refunded.add(b.paymentId); // the first try refunded, then crashed before saving
  assert.equal((await webhook(b.orderId, b.paymentId, b.eventId)).status, 200);
  assert.equal(await statusOf(b.id), "refunded");
});

test("a wrong signature is rejected and nothing is saved", async () => {
  const b = await newBooking();
  assert.equal((await webhook(b.orderId, b.paymentId, b.eventId, "wrong")).status, 400);
  assert.equal(await statusOf(b.id), "pending");
  assert.equal((await one("SELECT count(*)::int AS n FROM payment_events", [])).n, 0);
});

test("a paused theatre's shows can't be booked, even from a direct link", async () => {
  const db = createDb(env.DATABASE_URL as string);
  try {
    assert.equal(bookableOnline((await loadShow(db, showId))!), true);
    await pg.exec("UPDATE theatres SET status = 'suspended'");
    assert.equal(bookableOnline((await loadShow(db, showId))!), false);
  } finally {
    await pg.exec("UPDATE theatres SET status = 'active'");
    await db.$client.end();
  }
});

test("Coming soon lists only unreleased movies; released ones need shows in the city", async () => {
  const day = (offset: number) => indiaToday(Date.now() + offset * 86_400_000);
  const add = (slug: string, status: string, date: string | null) =>
    pg.query("INSERT INTO movies (title, slug, duration_min, languages, status, release_date) VALUES ($1, $1, 100, '{Hindi}', $2, $3)", [slug, status, date]);
  await add("out-yesterday", "coming_soon", day(-1));
  await add("out-today", "coming_soon", day(0));
  await add("out-tomorrow", "coming_soon", day(1));
  await add("no-date", "coming_soon", null);
  await add("released-no-shows", "now_showing", day(-5));

  const site = new Hono<AppEnv>();
  site.use("*", withDb);
  site.route("/", catalog);
  const lists = async () => {
    const pending: Promise<unknown>[] = [];
    const res = await site.request("/movies?city=c", {}, env, { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {} } as never);
    const body = (await res.json()) as { nowShowing: { slug: string }[]; comingSoon: { slug: string }[] };
    await Promise.all(pending);
    return { now: body.nowShowing.map((m) => m.slug).sort(), soon: body.comingSoon.map((m) => m.slug).sort() };
  };
  assert.deepEqual(await lists(), { now: ["m"], soon: ["no-date", "out-tomorrow"] });

  // A theatre adds a show: the movie moves to Movies, released or not.
  await pg.exec(`INSERT INTO shows (movie_id, screen_id, theatre_id, starts_at, ends_at, language, prices)
    SELECT m.id, h.screen_id, h.theatre_id, now() + interval '3 days' + (row_number() over ()) * interval '4 hours',
           now() + interval '3 days 2 hours' + (row_number() over ()) * interval '4 hours', 'Hindi', '{"classic": 15000}'
    FROM movies m, (SELECT screen_id, theatre_id FROM shows LIMIT 1) h WHERE m.slug IN ('out-yesterday', 'out-tomorrow')`);
  assert.deepEqual(await lists(), { now: ["m", "out-tomorrow", "out-yesterday"], soon: ["no-date"] });
});

test("India's date changes at midnight in India, not in UTC", () => {
  assert.equal(indiaToday(Date.parse("2026-12-24T18:29:00Z")), "2026-12-24");
  assert.equal(indiaToday(Date.parse("2026-12-24T18:30:00Z")), "2026-12-25");
});

test("the app gets a login token; browsers get only a cookie", async () => {
  const email = "app@example.com";
  const code = async () => (await post("/auth/email/start", { email })).body.devCode as string;

  const web = await post("/auth/email/verify", { email, code: await code() });
  assert.deepEqual(web.body, { ok: true }); // the token never reaches a page's scripts
  assert.match(web.cookie ?? "", /HttpOnly/i);

  const phone = await post("/auth/email/verify", { email, code: await code(), app: true });
  assert.equal(phone.cookie, null);
  const as = { headers: { authorization: `Bearer ${phone.body.token}` } };
  assert.equal((await call("/auth/me", as)).body.user.email, email);
  assert.equal((await call("/auth/me", { headers: { authorization: `Bearer ${phone.body.token}x` } })).body.user, null);

  assert.equal((await call("/auth/logout", { method: "POST", ...as })).status, 200);
  assert.equal((await call("/auth/me", as)).body.user, null);
});

test("Google sign-in in the app: only the app that started it gets a login", async () => {
  Object.assign(env, { GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret" });
  const realFetch = globalThis.fetch;
  const claims = { aud: "client", iss: "https://accounts.google.com", email: "g@example.com", email_verified: true, name: "G" };
  globalThis.fetch = (async (url: any, init: any) =>
    String(url).startsWith("https://oauth2.googleapis.com/")
      ? Response.json({ id_token: `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s` })
      : realFetch(url, init)) as typeof fetch;
  const go = async (path: string, cookie = "") => {
    const pending: Promise<unknown>[] = [];
    const res = await app.request(path, { headers: { cookie } }, env, { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {} } as never);
    await Promise.all(pending); // the test database takes one connection at a time
    return res;
  };
  /** Start at /auth/google, "sign in" at Google, and return where the browser is sent next. */
  const google = async (query: string, answer = "code=abc") => {
    const start = await go(`/auth/google?${query}`);
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    const back = await go(`/auth/google/callback?${answer}&state=${state}`, start.headers.get("set-cookie")!.split(";")[0]);
    return { to: back.headers.get("location")!, cookies: back.headers.get("set-cookie") ?? "" };
  };
  try {
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const { to, cookies } = await google(`app=${challenge}`);
    assert.match(to, /^bookit:\/\/google\?code=/);
    assert.doesNotMatch(cookies, /bookit_session/);
    const code = new URL(to).searchParams.get("code")!;

    assert.equal((await post("/auth/google/app", { code, verifier: randomBytes(32).toString("base64url") })).status, 400); // another app caught the link
    assert.equal((await call("/auth/me", { headers: { authorization: `Bearer ${code}` } })).body.user, null); // a code is not a login
    const { token } = (await post("/auth/google/app", { code, verifier })).body;
    assert.equal((await call("/auth/me", { headers: { authorization: `Bearer ${token}` } })).body.user.email, "g@example.com");

    assert.equal((await google(`app=${challenge}`, "error=access_denied")).to, "bookit://google?error=google_cancelled");
    assert.equal((await call("/auth/google?app=short")).status, 400);

    // The website's own sign-in is unchanged: a cookie, and back to the page it came from.
    const web = await google("next=/bookings");
    assert.equal(web.to, "http://localhost:3100/bookings");
    assert.match(web.cookies, /bookit_session=/);
    assert.equal((await google("next=app:x", "error=x")).to, "http://localhost:3100/login?error=google_cancelled&next=%2F");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("the app's payment page confirms only a payment signed by Razorpay", async () => {
  const b = await newBooking();
  await pg.query("UPDATE bookings SET hold_expires_at = now() + interval '5 minutes' WHERE id = $1", [b.id]);
  const page = `/pay/${encodeURIComponent(b.orderId)}`;
  const info = (await call(page)).body;
  assert.deepEqual([info.state, info.bookingId, info.amountPaise, info.description], ["open", b.id, 15000, "M · T"]);
  assert.equal((await call("/pay/order_unknown")).status, 404);

  const sign = (order: string) => createHmac("sha256", "x").update(`${order}|${b.paymentId}`).digest("hex");
  const paid = { razorpay_order_id: b.orderId, razorpay_payment_id: b.paymentId, razorpay_signature: sign(b.orderId) };
  assert.equal((await post(`${page}/verify`, { ...paid, razorpay_signature: "0".repeat(64) })).status, 400);
  assert.equal((await post("/pay/order_other/verify", paid)).status, 400); // another order's page
  assert.equal(await statusOf(b.id), "pending");

  assert.equal((await post(`${page}/verify`, paid)).status, 200);
  assert.equal(await statusOf(b.id), "confirmed");
  assert.equal((await call(page)).body.state, "paid");
});

test("the payment page is closed once the seats are no longer held", async () => {
  const b = await newBooking();
  await pg.query("UPDATE bookings SET hold_expires_at = now() - interval '1 second' WHERE id = $1", [b.id]);
  assert.equal((await call(`/pay/${b.orderId}`)).body.state, "closed");
});
