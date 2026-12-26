import { z } from "zod";
import type { UserRole } from "./constants";

/** How long a login lasts. */
export const SESSION_DAYS = 30;
/** Email login codes: validity and limits. */
export const OTP_MINUTES = 10;
/** Login codes one IP address may request per hour (stops one machine spamming many inboxes). */
export const OTP_MAX_PER_IP_HOUR = 20;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_HOUR = 5;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: "Enter a valid email address" }));

export const emailStartSchema = z.object({ email });
export const emailVerifySchema = z.object({
  email,
  code: z.string().trim().regex(/^\d{6}$/, { error: "Enter the 6-digit code" }),
  /** The mobile app: answer with a login token (kept in the phone's secure storage) instead of a cookie. */
  app: z.boolean().optional(),
});

/** Google sign-in in the app: the code from the return link, and the secret only this app has (PKCE). */
export const appGoogleSchema = z.object({ code: z.string().min(1).max(500), verifier: z.string().min(43).max(128) });

/** The signed-in user as the API returns it (GET /auth/me). */
export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: UserRole;
}

/** A safe in-app path to return to after login ("/x", never "//evil.com" or a full URL). */
export function safeNextPath(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) ? next : "/";
}
