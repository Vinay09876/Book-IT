/**
 * Request logging. Runs around every API request:
 *
 * - Every request: one JSON line in Cloudflare's Workers logs (dashboard → Workers → bookit-api → Logs),
 *   searchable by request id, path or status.
 * - Failed requests are also saved to `request_logs` (read them with `npm run logs:failures`), with the
 *   reason: the API's error code, validation messages, or the crash message and stack.
 * - Every response carries `x-request-id`, so a problem a user reports can be found in both places.
 *
 * Not saved: "not signed in" (401) and plain page-not-found (GET 404); bots and signed-out visitors
 * cause those all day. No personal data is stored: user id only, never request bodies.
 */
import { createMiddleware } from "hono/factory";
import { createDb, schema as s } from "@bookit/db";
import { dbUrl } from "./alerts";
import type { AppEnv } from "./types";

/** Saved failures per minute, per Worker instance: a flood of bad requests can't flood the database. */
const MAX_SAVED_PER_MIN = 60;
let windowStart = 0;
let savedInWindow = 0;

function shouldSave(method: string, status: number) {
  if (status < 400 || status === 401) return false;
  if (status === 404 && method === "GET") return false;
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    savedInWindow = 0;
  }
  return ++savedInWindow <= MAX_SAVED_PER_MIN;
}

/** "invalid_body" details → "prices.classic: At least ₹10; customerPhone: Enter a 10-digit mobile number" */
function describe(body: { error?: unknown; details?: unknown; reason?: unknown; unavailable?: unknown; unknown?: unknown } | null) {
  if (!body) return null;
  const parts: string[] = [];
  if (Array.isArray(body.details))
    for (const d of body.details.slice(0, 8) as { path?: unknown[]; message?: string }[])
      parts.push(`${(d.path ?? []).join(".") || "body"}: ${d.message ?? "invalid"}`);
  if (Array.isArray(body.unavailable)) parts.push(`seats taken: ${body.unavailable.join(", ")}`);
  if (Array.isArray(body.unknown)) parts.push(`seats not on this screen: ${body.unknown.join(", ")}`);
  if (typeof body.reason === "string" && body.reason !== body.error) parts.push(`reason: ${body.reason}`);
  return parts.length ? parts.join("; ").slice(0, 1000) : null;
}

export const requestLog = createMiddleware<AppEnv>(async (c, next) => {
  const started = Date.now();
  // Cloudflare's Ray id ties our record to Cloudflare's own logs; locally, a random id.
  const requestId = c.req.header("cf-ray")?.split("-")[0] ?? crypto.randomUUID().slice(0, 16);
  await next();
  if (c.req.method === "OPTIONS" || c.req.header("upgrade")) return; // CORS preflights, WebSockets

  const status = c.res.status;
  const ms = Date.now() - started;
  const method = c.req.method;
  const path = new URL(c.req.url).pathname;
  const userId = c.get("userId") ?? null;
  try {
    c.header("x-request-id", requestId);
  } catch {
    /* a response from the cache can't be changed */
  }

  let errorCode: string | null = null;
  let message: string | null = null;
  let detail: string | null = null;
  if (status >= 400) {
    if (c.error) {
      errorCode = "internal_error";
      message = c.error.message.slice(0, 1000);
      detail = c.error.stack?.slice(0, 3000) ?? null;
    } else if (c.res.headers.get("content-type")?.includes("application/json")) {
      const body = (await c.res
        .clone()
        .json()
        .catch(() => null)) as Parameters<typeof describe>[0];
      errorCode = typeof body?.error === "string" ? body.error : typeof body?.reason === "string" ? body.reason : null;
      message = describe(body);
    }
  }

  const line = { ev: "request", id: requestId, method, path, status, ms, user: userId, ...(errorCode ? { error: errorCode } : {}), ...(message ? { why: message } : {}) };
  if (status >= 500) console.error(JSON.stringify(line));
  else if (status >= 400) console.warn(JSON.stringify(line));
  else console.log(JSON.stringify(line));

  if (!shouldSave(method, status)) return;
  const url = dbUrl(c.env);
  if (!url) return;
  const save = (async () => {
    const db = createDb(url);
    try {
      await db.insert(s.requestLogs).values({ requestId, method, path: path.slice(0, 300), status, errorCode, message, detail, userId, durationMs: ms });
    } catch (e) {
      console.error("Could not save the request log", e);
    } finally {
      await db.$client.end({ timeout: 5 });
    }
  })();
  try {
    c.executionCtx.waitUntil(save);
  } catch {
    /* no execution context */
  }
});
