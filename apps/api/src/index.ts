import { Hono } from "hono";
import { cors } from "hono/cors";
import { cache } from "hono/cache";
import { holdSeatsRequestSchema, layoutSeatIds } from "@bookit/shared";
import { withDb } from "./db";
import { catalog, loadShow } from "./routes/catalog";
import type { AppEnv, Bindings } from "./types";

export { ShowSeats } from "./show-seats";

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  const origins = c.env.WEB_ORIGINS.split(",").map((o) => o.trim());
  return cors({ origin: origins, credentials: true })(c, next);
});

/**
 * TEMPORARY auth stub until real auth lands (PLAN.md, Phase 1).
 * In development only, the user is taken from the `x-dev-user` header.
 * In any other environment, requests have no user.
 */
app.use("*", async (c, next) => {
  c.set("userId", c.env.ENVIRONMENT === "development" ? (c.req.header("x-dev-user") ?? null) : null);
  await next();
});

app.get("/health", (c) => c.json({ ok: true, env: c.env.ENVIRONMENT }));

// ---------- catalogue (DB-backed, cacheable) ----------
// The cache runs BEFORE withDb: a cached response never opens a database connection.
// It stores responses per their Cache-Control header (Cloudflare Cache API; per data centre).
const catalogCache = cache({ cacheName: "bookit-catalog", wait: false, onCacheNotAvailable: false });
for (const path of ["/cities", "/movies", "/movies/*"]) app.use(path, catalogCache, withDb);
app.get("/shows/:showId", catalogCache, withDb);
app.route("/", catalog);

// ---------- live seats (Durable Object) ----------
const seatsFor = (env: Bindings, showId: string) => env.SHOW_SEATS.get(env.SHOW_SEATS.idFromName(showId));

/** Live seat status for a show. Never cache: it changes every second during a rush. */
app.get("/shows/:showId/seats", async (c) => {
  const state = await seatsFor(c.env, c.req.param("showId")).getState(c.get("userId") ?? undefined);
  c.header("Cache-Control", "no-store");
  return c.json(state);
});

app.post("/shows/:showId/hold", withDb, async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const body = holdSeatsRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);

  const showId = c.req.param("showId");
  const show = await loadShow(c.get("db"), showId);
  if (!show) return c.json({ error: "not_found" }, 404);
  if (show.status !== "scheduled" || show.startsAt.getTime() <= Date.now())
    return c.json({ error: "show_unavailable" }, 409);

  const valid = new Set(layoutSeatIds(show.screen.layout));
  const unknown = body.data.seatIds.filter((id) => !valid.has(id));
  if (unknown.length) return c.json({ error: "invalid_seats", unknown }, 400);

  const result = await seatsFor(c.env, showId).hold(userId, body.data.seatIds);
  c.header("Cache-Control", "no-store");
  return c.json(result, result.ok ? 200 : 409);
});

app.delete("/shows/:showId/hold/:holdId", async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);
  const ok = await seatsFor(c.env, c.req.param("showId")).release(c.req.param("holdId"), userId);
  return c.json({ ok }, ok ? 200 : 404);
});

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});

export default app;
