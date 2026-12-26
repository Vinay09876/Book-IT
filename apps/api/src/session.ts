/**
 * Login sessions.
 *
 * The token is `<sessionId>.<userId>.<expiresAtSeconds>.<signature>` (HMAC-SHA256 with AUTH_SECRET).
 * - Every request checks only the signature: no database call, so seat polling stays cheap.
 * - The sessions table keeps a SHA-256 of the token, so a session can be ended (logout, and
 *   payment/account actions re-check it with `loadSessionUser`).
 * Browsers get it as an HttpOnly cookie; the future mobile app sends `Authorization: Bearer <token>`.
 */
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { SESSION_DAYS, type SessionUser } from "@bookit/shared";
import { schema } from "@bookit/db";
import type { Db } from "./db";

const { sessions, users } = schema;
import type { AppEnv, Bindings } from "./types";

export const SESSION_COOKIE = "bookit_session";
const enc = new TextEncoder();

// ---------- crypto helpers (Web Crypto: fast, no libraries) ----------
export const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export function randomToken(bytes = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(text: string) {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

let keyCache: { secret: string; key: CryptoKey } | null = null;
async function hmacKey(secret: string) {
  if (keyCache?.secret !== secret) {
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
      "verify",
    ]);
    keyCache = { secret, key };
  }
  return keyCache.key;
}

function authSecret(env: Bindings) {
  if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) throw new Error("AUTH_SECRET missing or too short (32+ chars).");
  return env.AUTH_SECRET;
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

/** Returns the user id if the token is genuine and not expired. No database call. */
export async function verifyToken(env: Bindings, token: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [sid, uid, exp, sig] = parts as [string, string, string, string];
  if (!sid || !uid || !(Number(exp) * 1000 > Date.now())) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(authSecret(env)), fromB64url(sig), enc.encode(`${sid}.${uid}.${exp}`));
    return ok ? uid : null;
  } catch {
    return null;
  }
}

function tokenFrom(c: Context<AppEnv>) {
  const auth = c.req.header("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  return getCookie(c, SESSION_COOKIE) ?? null;
}

/** Sets c.get("userId") for every request (null when signed out). */
export const readSession = createMiddleware<AppEnv>(async (c, next) => {
  const token = tokenFrom(c);
  c.set("userId", token ? await verifyToken(c.env, token) : null);
  await next();
});

// ---------- Google sign-in in the app ----------
/**
 * After Google sign-in in the phone's browser, the app is reopened with a link holding this code.
 * Another app could catch that link, so the code alone is useless: it works only together with the
 * secret ("verifier") whose hash the app sent at the start (PKCE), and only for two minutes.
 * The signed text starts with "app-code~", so a code can never pass as a login token or the reverse.
 */
const APP_CODE_MS = 2 * 60_000;
const appCodeText = (userId: string, exp: string, challenge: string) => enc.encode(`app-code~${userId}~${exp}~${challenge}`);

export async function makeAppCode(env: Bindings, userId: string, challenge: string) {
  const exp = String(Date.now() + APP_CODE_MS);
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(authSecret(env)), appCodeText(userId, exp, challenge));
  return `${userId}~${exp}~${b64url(sig)}`;
}

/** The user id, or null if the code is fake, too old, or belongs to another app's sign-in. */
export async function readAppCode(env: Bindings, code: string, verifier: string): Promise<string | null> {
  const [userId, exp, sig, ...rest] = code.split("~");
  if (!userId || !exp || !sig || rest.length || !(Number(exp) > Date.now())) return null;
  try {
    const text = appCodeText(userId, exp, await sha256(verifier));
    return (await crypto.subtle.verify("HMAC", await hmacKey(authSecret(env)), fromB64url(sig), text)) ? userId : null;
  } catch {
    return null;
  }
}

// ---------- creating and ending sessions ----------
/** Creates a login and returns its token. Browsers get it as a cookie; the app (cookie: false) keeps the token itself. */
export async function startSession(c: Context<AppEnv>, db: Db, userId: string, { cookie = true } = {}) {
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const sid = crypto.randomUUID();
  const payload = `${sid}.${userId}.${Math.floor(expiresAt.getTime() / 1000)}`;
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(authSecret(c.env)), enc.encode(payload));
  const token = `${payload}.${b64url(sig)}`;

  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  await db.insert(sessions).values({
    id: sid,
    userId,
    tokenHash: await sha256(token),
    expiresAt,
    userAgent: c.req.header("user-agent")?.slice(0, 300) ?? null,
  });

  if (cookie) setCookie(c, SESSION_COOKIE, token, { ...cookieBase(c.env), maxAge: SESSION_DAYS * 86_400 });
  return token;
}

export async function endSession(c: Context<AppEnv>, db: Db) {
  const token = tokenFrom(c);
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, await sha256(token)));
  deleteCookie(c, SESSION_COOKIE, cookieBase(c.env));
}

/** Full check (signature + session not ended) and the user's profile. One DB query. */
export async function loadSessionUser(c: Context<AppEnv>, db: Db): Promise<SessionUser | null> {
  const token = tokenFrom(c);
  if (!token || !c.get("userId")) return null;
  const [row] = await db
    .select({ id: users.id, email: users.email, name: users.name, avatarUrl: users.avatarUrl, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, await sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

export function cookieBase(env: Bindings) {
  const dev = env.ENVIRONMENT === "development";
  return {
    path: "/",
    httpOnly: true,
    secure: !dev,
    sameSite: "Lax" as const,
    // Production: shared by bookit.vinaycode.com and api.bookit.vinaycode.com.
    ...(!dev && env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

/** Creates the user on first login, or returns the existing one (emails are stored lower-case). */
export async function upsertUser(
  db: Db,
  profile: { email: string; name?: string | null; avatarUrl?: string | null },
): Promise<string> {
  const rows = await db.execute<{ id: string }>(sql`
    INSERT INTO users (email, email_verified, name, avatar_url)
    VALUES (${profile.email.toLowerCase()}, true, ${profile.name ?? null}, ${profile.avatarUrl ?? null})
    ON CONFLICT ((lower(email))) DO UPDATE SET
      email_verified = true,
      name = coalesce(users.name, excluded.name),
      avatar_url = coalesce(users.avatar_url, excluded.avatar_url),
      updated_at = now()
    RETURNING id`);
  return (rows as unknown as { id: string }[])[0]!.id;
}
