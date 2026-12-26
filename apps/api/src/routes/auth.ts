/**
 * Sign-in: email one-time code, and Google (OAuth "authorization code" flow).
 *
 *   POST /auth/email/start   { email }        → sends a 6-digit code
 *   POST /auth/email/verify  { email, code }  → signs in (sets the session cookie; with app: true, returns { token })
 *   GET  /auth/google?next=/path              → redirects to Google
 *   GET  /auth/google?app=<challenge>         → same, for the mobile app
 *   GET  /auth/google/callback                → signs in, redirects back to the web app (or into the mobile app)
 *   POST /auth/google/app    { code, verifier } → the mobile app swaps its return code for a login token
 *   GET  /auth/me                             → { user } or { user: null }
 *   POST /auth/logout
 */
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { and, count, desc, eq, gt, lt, sql } from "drizzle-orm";
import { schema } from "@bookit/db";
import {
  OTP_MAX_ATTEMPTS,
  OTP_MAX_PER_HOUR,
  OTP_MAX_PER_IP_HOUR,
  OTP_MINUTES,
  appGoogleSchema,
  emailStartSchema,
  emailVerifySchema,
  safeNextPath,
} from "@bookit/shared";
import { withDb } from "../db";
import { sendLoginCode } from "../email";
import { cookieBase, endSession, loadSessionUser, makeAppCode, randomToken, readAppCode, sha256, startSession, upsertUser } from "../session";
import type { AppEnv } from "../types";

const { emailOtps } = schema;
export const auth = new Hono<AppEnv>();

auth.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

const codeHash = (email: string, code: string) => sha256(`${email}:${code}`);

// ---------- email code ----------
auth.post("/email/start", withDb, async (c) => {
  const body = emailStartSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_email" }, 400);
  const { email } = body.data;
  const db = c.get("db");

  const now = new Date();
  await db.delete(emailOtps).where(and(eq(emailOtps.email, email), lt(emailOtps.expiresAt, new Date(now.getTime() - 3_600_000))));
  const [{ recent }] = (await db
    .select({ recent: count() })
    .from(emailOtps)
    .where(and(eq(emailOtps.email, email), gt(emailOtps.createdAt, new Date(now.getTime() - 3_600_000))))) as [{ recent: number }];
  if (recent >= OTP_MAX_PER_HOUR) return c.json({ error: "too_many_requests" }, 429);

  const ip = c.req.header("cf-connecting-ip");
  const ipHash = ip ? await sha256(`ip:${ip}`) : null;
  if (ipHash) {
    await db.delete(emailOtps).where(and(eq(emailOtps.ipHash, ipHash), lt(emailOtps.expiresAt, new Date(now.getTime() - 3_600_000))));
    const [{ fromIp }] = (await db
      .select({ fromIp: count() })
      .from(emailOtps)
      .where(and(eq(emailOtps.ipHash, ipHash), gt(emailOtps.createdAt, new Date(now.getTime() - 3_600_000))))) as [{ fromIp: number }];
    if (fromIp >= OTP_MAX_PER_IP_HOUR) return c.json({ error: "too_many_requests" }, 429);
  }

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
  await db.insert(emailOtps).values({
    email,
    codeHash: await codeHash(email, code),
    ipHash,
    expiresAt: new Date(now.getTime() + OTP_MINUTES * 60_000),
  });

  if (c.env.ENVIRONMENT === "development") {
    // Development: show the code on screen (never in production), and email it too if configured.
    console.log(`[dev] Login code for ${email}: ${code}`);
    if (c.env.RESEND_API_KEY && !email.endsWith("@example.com")) await sendLoginCode(c.env, email, code);
    return c.json({ ok: true, devCode: code });
  }
  if (!c.env.RESEND_API_KEY) return c.json({ error: "email_unavailable" }, 503);
  const sent = await sendLoginCode(c.env, email, code);
  if (!sent) return c.json({ error: "email_failed" }, 502);
  return c.json({ ok: true });
});

auth.post("/email/verify", withDb, async (c) => {
  const body = emailVerifySchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_code" }, 400);
  const { email, code, app } = body.data;
  const db = c.get("db");

  const [otp] = await db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.email, email), gt(emailOtps.expiresAt, new Date())))
    .orderBy(desc(emailOtps.createdAt))
    .limit(1);
  if (!otp) return c.json({ error: "code_expired" }, 400);
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return c.json({ error: "too_many_attempts" }, 429);

  if (otp.codeHash !== (await codeHash(email, code))) {
    await db.update(emailOtps).set({ attempts: sql`${emailOtps.attempts} + 1` }).where(eq(emailOtps.id, otp.id));
    return c.json({ error: "wrong_code", attemptsLeft: OTP_MAX_ATTEMPTS - otp.attempts - 1 }, 400);
  }

  await db.delete(emailOtps).where(eq(emailOtps.email, email));
  const userId = await upsertUser(db, { email });
  const token = await startSession(c, db, userId, { cookie: !app });
  // Browsers never see the token (their cookie is HttpOnly); only the app is given it.
  return c.json(app ? { ok: true, token } : { ok: true });
});

// ---------- Google ----------
const OAUTH_COOKIE = "bookit_oauth";
const webUrl = (c: Context<AppEnv>, path = "/") => `${c.env.WEB_ORIGINS.split(",")[0]!.trim()}${path}`;
/** Locally, `wrangler dev` reports the live address as the request's own, so API_ORIGIN (.dev.vars) is used. */
const redirectUri = (c: Context<AppEnv>) =>
  `${(c.env.ENVIRONMENT === "development" && c.env.API_ORIGIN) || new URL(c.req.url).origin}/auth/google/callback`;

/** Where the app is reopened after Google ("scheme" in apps/mobile/app.json). */
const APP_RETURN = "bookit://google";
/** The app shown in a browser while developing (npm run dev:app) can't open bookit:// links. */
const DEV_APP_RETURN = "http://localhost:8081/login";

auth.get("/google", (c) => {
  // The app sends a hash (43 characters) instead of a page to return to. It is remembered in `next`'s
  // place as "app:<hash>" or "dev:<hash>", which can't be mistaken for a page: those start with "/".
  const challenge = c.req.query("app");
  if (challenge !== undefined && !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return c.json({ error: "invalid_challenge" }, 400);
  const inBrowser = c.env.ENVIRONMENT === "development" && c.req.query("web") === "1";
  const next = challenge ? `${inBrowser ? "dev" : "app"}:${challenge}` : safeNextPath(c.req.query("next"));
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET)
    return googleFailed(c, next, "google_unavailable");

  const state = randomToken(16);
  setCookie(c, OAUTH_COOKIE, `${state}|${next}`, { ...cookieBase(c.env), path: "/auth/google", maxAge: 600 });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(c),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  }).toString();
  return c.redirect(url.toString());
});

const appSignIn = (next: string) => {
  const m = /^(app|dev):(.+)$/.exec(next);
  return m && { url: m[1] === "dev" ? DEV_APP_RETURN : APP_RETURN, challenge: m[2]! };
};

function googleFailed(c: Context<AppEnv>, next: string, reason: string) {
  const app = appSignIn(next);
  if (app) return c.redirect(`${app.url}?error=${reason}`);
  return c.redirect(webUrl(c, `/login?error=${reason}&next=${encodeURIComponent(safeNextPath(next))}`));
}

auth.get("/google/callback", withDb, async (c) => {
  const saved = getCookie(c, OAUTH_COOKIE) ?? "";
  deleteCookie(c, OAUTH_COOKIE, { ...cookieBase(c.env), path: "/auth/google" });
  const [state, next = "/"] = saved.split("|");
  const fail = (reason: string) => googleFailed(c, next, reason);

  const code = c.req.query("code");
  if (c.req.query("error")) return fail("google_cancelled");
  if (!code || !state || c.req.query("state") !== state) return fail("google_failed");

  // Exchange the code directly with Google over HTTPS. The ID token comes straight from Google,
  // so its signature does not need checking (OpenID Connect Core 3.1.3.7).
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID!,
      client_secret: c.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(c),
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    console.error("Google token exchange failed", res.status, await res.text());
    return fail("google_failed");
  }
  const { id_token } = (await res.json()) as { id_token?: string };
  const claims = parseJwtPayload(id_token);
  if (
    !claims ||
    claims.aud !== c.env.GOOGLE_CLIENT_ID ||
    !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss ?? "") ||
    !claims.email ||
    claims.email_verified !== true
  )
    return fail("google_failed");

  const db = c.get("db");
  const userId = await upsertUser(db, { email: claims.email, name: claims.name, avatarUrl: claims.picture });
  const app = appSignIn(next);
  if (app) return c.redirect(`${app.url}?code=${encodeURIComponent(await makeAppCode(c.env, userId, app.challenge))}`);
  await startSession(c, db, userId);
  return c.redirect(webUrl(c, safeNextPath(next)));
});

auth.post("/google/app", withDb, async (c) => {
  const body = appGoogleSchema.safeParse(await c.req.json().catch(() => null));
  const userId = body.success ? await readAppCode(c.env, body.data.code, body.data.verifier) : null;
  if (!userId) return c.json({ error: "google_failed" }, 400);
  return c.json({ ok: true, token: await startSession(c, c.get("db"), userId, { cookie: false }) });
});

function parseJwtPayload(jwt?: string) {
  try {
    const part = jwt?.split(".")[1];
    if (!part) return null;
    const json = new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)));
    return JSON.parse(json) as { aud?: string; iss?: string; email?: string; email_verified?: boolean; name?: string; picture?: string };
  } catch {
    return null;
  }
}

// ---------- session ----------
auth.get(
  "/me",
  async (c, next) => {
    if (!c.get("userId")) return c.json({ user: null }); // no or invalid cookie: no DB call
    await next();
  },
  withDb,
  async (c) => {
    const user = await loadSessionUser(c, c.get("db"));
    if (!user) await endSession(c, c.get("db")); // ended elsewhere (logout on another device)
    return c.json({ user });
  },
);

auth.post("/logout", withDb, async (c) => {
  await endSession(c, c.get("db"));
  return c.json({ ok: true });
});
