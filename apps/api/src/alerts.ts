/**
 * Alerts for the admin (free: Cloudflare cron + Resend).
 *
 * - API crashes are recorded as they happen (reportCrash, from app.onError).
 * - Every hour healthCheck() looks for things that need a person: the website not answering,
 *   Razorpay keys not working, customers who paid but whose refund failed, refunds for a
 *   cancelled show stuck for hours. Each finding is recorded too.
 * - Then one email goes to every admin with everything not yet sent. A lasting problem (same key)
 *   is recorded at most once a day, so it doesn't fill the inbox (Resend free: 100 emails/day).
 */
import type { Context } from "hono";
import { and, count, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { createDb, schema as s, type Db } from "@bookit/db";
import { emailConfigured, sendAlert } from "./email";
import { paymentFullyRefunded, razorpayConfigured, razorpayKeysWork } from "./razorpay";
import type { AppEnv, Bindings } from "./types";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Refunds for a cancelled show should be done within minutes; alert after this long. */
const STUCK_REFUND_MS = 6 * HOUR;
const KEEP_MS = 30 * DAY;

export function dbUrl(env: Bindings) {
  return env.ENVIRONMENT === "development" && env.DATABASE_URL ? env.DATABASE_URL : (env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL);
}

/** Record a problem, unless the same key was already recorded in the last 24 hours. */
export async function recordProblem(db: Db, key: string, message: string, detail?: string) {
  const [recent] = await db
    .select({ id: s.appErrors.id })
    .from(s.appErrors)
    .where(and(eq(s.appErrors.key, key), gte(s.appErrors.createdAt, new Date(Date.now() - DAY))))
    .limit(1);
  if (recent) return false;
  const added = await db
    .insert(s.appErrors)
    .values({ key, message: message.slice(0, 300), detail: detail?.slice(0, 1500) ?? null })
    .onConflictDoNothing()
    .returning({ id: s.appErrors.id });
  return added.length > 0;
}

/** From app.onError: note the crash without slowing the error response down. */
export function reportCrash(c: Context<AppEnv>, err: unknown) {
  const url = dbUrl(c.env);
  if (!url) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const where = `${c.req.method} ${new URL(c.req.url).pathname}`;
  // Ids in the path would make every crash look new: group by the path's shape.
  const shape = where.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id");
  const task = (async () => {
    const db = createDb(url);
    try {
      await recordProblem(db, `crash:${shape}:${e.message.slice(0, 80)}`, `API error on ${shape}: ${e.message}`, `${where}\n${e.stack ?? ""}`);
    } catch (x) {
      console.error("Could not record the crash", x);
    } finally {
      await db.$client.end({ timeout: 5 });
    }
  })();
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    /* no execution context (tests) */
  }
}

/** The hourly check (cron "47 * * * *"). Returns what it found, for logs and tests. */
export async function healthCheck(env: Bindings) {
  const url = dbUrl(env);
  if (!url) return { found: 0, sent: 0 };
  const db = createDb(url);
  let found = 0;
  const note = async (key: string, message: string, detail?: string) => {
    if (await recordProblem(db, key, message, detail)) found++;
  };
  try {
    // 1. The website answers.
    const web = env.WEB_ORIGINS.split(",")[0]!.trim();
    try {
      const res = await fetch(web, { signal: AbortSignal.timeout(15_000), redirect: "manual" });
      if (res.status >= 500) await note("web_down", `The website ${web} is failing (HTTP ${res.status})`, "Check Cloudflare → Workers → bookit-web → Logs. A recent deploy may need rolling back.");
    } catch (e) {
      await note("web_down", `The website ${web} did not answer`, String(e));
    }

    // 2. Payments can be taken.
    if (razorpayConfigured(env)) {
      const ok = await razorpayKeysWork(env);
      if (ok === false) await note("razorpay_keys", "Razorpay rejected our API keys: customers can't pay", "The keys may have been regenerated or the account suspended. Check the Razorpay dashboard, then update the API secrets.");
      if (ok === null) await note("razorpay_unreachable", "Razorpay did not answer the hourly check", "Usually a short Razorpay outage. If it keeps happening, check status.razorpay.com.");
    }

    // 3. Customers who paid but whose automatic refund failed: needs a manual refund.
    const failed = await db
      .select({ id: s.bookings.id, paymentId: s.bookings.paymentId, total: s.bookings.totalPaise })
      .from(s.bookings)
      .where(and(eq(s.bookings.status, "failed"), isNotNull(s.bookings.paymentId)))
      .limit(20);
    for (const b of failed) {
      // Refunded by hand in the Razorpay dashboard since? Then close it, and stop reminding.
      if (razorpayConfigured(env) && (await paymentFullyRefunded(env, b.paymentId!).catch(() => false))) {
        await db.update(s.bookings).set({ status: "refunded" }).where(and(eq(s.bookings.id, b.id), eq(s.bookings.status, "failed")));
        continue;
      }
      await note(
        `refund_failed:${b.id}`,
        `A customer paid ₹${(b.total / 100).toFixed(2)} but the automatic refund failed`,
        `Refund payment ${b.paymentId} by hand in the Razorpay dashboard (Payments → search the id → Refund). Booking ${b.id}. Once refunded, this reminder stops by itself.`,
      );
    }

    // 4. Refunds for cancelled shows that should have finished by now.
    const [stuck] = await db
      .select({ n: count() })
      .from(s.bookings)
      .where(and(eq(s.bookings.status, "cancelled"), isNotNull(s.bookings.paymentId), lt(s.bookings.cancelledAt, new Date(Date.now() - STUCK_REFUND_MS))));
    if (stuck && stuck.n > 0)
      await note("refunds_stuck", `${stuck.n} refunds for cancelled shows are still not done after 6 hours`, "The hourly job keeps retrying. Check Cloudflare → Workers → bookit-api → Logs for \"Show-cancel refund failed\".");

    // 5. Send everything not yet sent, to every admin.
    const unsent = await db.select().from(s.appErrors).where(isNull(s.appErrors.alertedAt)).orderBy(s.appErrors.createdAt).limit(30);
    let sent = 0;
    if (unsent.length && emailConfigured(env)) {
      const admins = (await db.select({ email: s.users.email }).from(s.users).where(eq(s.users.role, "admin")))
        // Development shares the live database: never email real admins from a local test.
        .filter((a) => env.ENVIRONMENT !== "development" || a.email.endsWith("@example.com"));
      if (admins.length && (await sendAlert(env, admins.map((a) => a.email), unsent.map((u) => ({ message: u.message, detail: u.detail, at: u.createdAt }))))) {
        await db.update(s.appErrors).set({ alertedAt: new Date() }).where(inArray(s.appErrors.id, unsent.map((u) => u.id)));
        sent = unsent.length;
      }
    }
    await db.delete(s.appErrors).where(lt(s.appErrors.createdAt, new Date(Date.now() - KEEP_MS)));
    console.log(`health: ${found} new problems, ${sent} sent to admins`);
    return { found, sent };
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}
