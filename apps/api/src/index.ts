import { Hono } from "hono";
import { cors } from "hono/cors";
import { cache } from "hono/cache";
import { effectivePrices, holdSeatsRequestSchema, layoutSeatIds, type HoldResult } from "@bookit/shared";
import { healthCheck, reportCrash } from "./alerts";
import { cleanup } from "./cleanup";
import { requestLog } from "./request-log";
import { dailyReports } from "./daily-report";
import { withDb } from "./db";
import { admin } from "./routes/admin";
import { auth } from "./routes/auth";
import { partner } from "./routes/partner";
import { bookings } from "./routes/bookings";
import { seatsFor } from "./seats";
import { bookableOnline, catalog, loadShow } from "./routes/catalog";
import { posters } from "./routes/posters";
import { readSession } from "./session";
import type { AppEnv, Bindings } from "./types";

export { ShowSeats } from "./show-seats";

/** 02:30 UTC = 08:00 in India. Must match wrangler.jsonc. */
const DAILY_REPORT_CRON = "30 2 * * *";
const HEALTH_CRON = "47 * * * *";

const app = new Hono<AppEnv>();

/** The mobile app shown in a browser while developing (npm run dev:app). */
const DEV_APP_ORIGIN = "http://localhost:8081";
const webOrigins = (env: Bindings) => [
  ...env.WEB_ORIGINS.split(",").map((o) => o.trim()),
  ...(env.ENVIRONMENT === "development" ? [DEV_APP_ORIGIN] : []),
];

/** Logs every request; failures are saved for the admin Logs page. Must stay first. */
app.use("*", requestLog);

app.use("*", async (c, next) => {
  if (c.req.path.endsWith("/live")) return next(); // WebSocket upgrades don't use CORS (checked in the route)
  return cors({ origin: webOrigins(c.env), credentials: true })(c, next);
});

/** Who is signed in (signature check only, no DB): c.get("userId"). */
app.use("*", readSession);

app.get("/health", (c) => c.json({ ok: true, env: c.env.ENVIRONMENT }));

app.route("/auth", auth);

// ---------- catalogue (DB-backed, cacheable) ----------
// The cache runs BEFORE withDb: a cached response never opens a database connection.
// It stores responses per their Cache-Control header (Cloudflare Cache API; per data centre).
const catalogCache = cache({ cacheName: "bookit-catalog", wait: false, onCacheNotAvailable: false });
for (const path of ["/cities", "/movies", "/movies/*"]) app.use(path, catalogCache, withDb);
app.get("/shows/:showId", catalogCache, withDb);
app.route("/", catalog);
// Before `bookings`, whose "*" middleware marks everything after it no-store.
app.route("/", posters);

// ---------- live seats (Durable Object) ----------

/** Live seat status for a show. Never cache: it changes every second during a rush. */
app.get("/shows/:showId/seats", async (c) => {
  const state = await seatsFor(c.env, c.req.param("showId")).getState(c.get("userId") ?? undefined);
  c.header("Cache-Control", "no-store");
  return c.json(state);
});

/**
 * Live seat updates: a WebSocket to the show's Durable Object, which pushes every change.
 * Browsers send cookies with WebSocket requests from any site, so the Origin is checked.
 * The mobile app is let through by its x-bookit-app header: phones add an Origin of their own, and
 * a web page can't set headers on a WebSocket, so no website can pretend to be the app.
 */
app.get("/shows/:showId/live", async (c) => {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return c.json({ error: "expected_websocket" }, 426);
  const origin = c.req.header("origin");
  if (origin && !c.req.header("x-bookit-app") && !webOrigins(c.env).includes(origin)) return c.json({ error: "forbidden_origin" }, 403);
  const showId = c.req.param("showId");
  if (!/^[0-9a-f-]{36}$/i.test(showId)) return c.json({ error: "not_found" }, 404);

  const headers = new Headers(c.req.raw.headers);
  headers.set("x-bookit-user", c.get("userId") ?? ""); // verified by readSession; never trusted from the client
  return seatsFor(c.env, showId).fetch(new Request(c.req.raw, { headers }));
});

app.post("/shows/:showId/hold", withDb, async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const body = holdSeatsRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);

  const showId = c.req.param("showId");
  const show = await loadShow(c.get("db"), showId);
  if (!show) return c.json({ error: "not_found" }, 404);
  if (!bookableOnline(show))
    return c.json({ error: "show_unavailable" }, 409);

  const valid = new Set(layoutSeatIds(show.screen.layout));
  const unknown = body.data.seatIds.filter((id) => !valid.has(id));
  if (unknown.length) return c.json({ error: "invalid_seats", unknown }, 400);

  const result = await seatsFor(c.env, showId).hold(userId, body.data.seatIds);
  c.header("Cache-Control", "no-store");
  if (!result.ok) return c.json(result, 409);
  // The prices this hold will be charged: fixed now, even if the show fills up while they pay.
  const prices = effectivePrices(show.prices, show.demandPricing, result.soldAtHold ?? 0, valid.size);
  return c.json({ ...result, prices } satisfies HoldResult);
});

app.delete("/shows/:showId/hold/:holdId", async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const ok = await seatsFor(c.env, c.req.param("showId")).release(c.req.param("holdId"), userId);
  return c.json({ ok }, ok ? 200 : 404);
});

// ---------- bookings & payments ----------
app.route("/", bookings);
app.route("/partner", partner);
app.route("/admin", admin);

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  reportCrash(c, err);
  return c.json({ error: "internal_error" }, 500);
});

export default {
  fetch: app.fetch,
  /** Crons (wrangler.jsonc "triggers"): hourly housekeeping, the hourly health check, and the owners' 8 AM (India) report. */
  scheduled(event, env, ctx) {
    ctx.waitUntil(event.cron === DAILY_REPORT_CRON ? dailyReports(env) : event.cron === HEALTH_CRON ? healthCheck(env) : cleanup(env));
  },
} satisfies ExportedHandler<Bindings>;
