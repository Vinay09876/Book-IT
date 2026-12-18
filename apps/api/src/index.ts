import { Hono } from "hono";
import { cors } from "hono/cors";
import { holdSeatsRequestSchema } from "@bookit/shared";

export { ShowSeats } from "./show-seats";

type AppEnv = { Bindings: Env; Variables: { userId: string | null } };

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

const seatsFor = (env: Env, showId: string) => env.SHOW_SEATS.get(env.SHOW_SEATS.idFromName(showId));

/** Live seat status for a show. Never cache: it changes every second during a rush. */
app.get("/shows/:showId/seats", async (c) => {
  const state = await seatsFor(c.env, c.req.param("showId")).getState(c.get("userId") ?? undefined);
  c.header("Cache-Control", "no-store");
  return c.json(state);
});

app.post("/shows/:showId/hold", async (c) => {
  const userId = c.get("userId");
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const body = holdSeatsRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);

  // TODO (Phase 1): load the show + screen layout from the DB, reject unknown seat ids
  // and shows that have started or are cancelled.
  const result = await seatsFor(c.env, c.req.param("showId")).hold(userId, body.data.seatIds);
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
