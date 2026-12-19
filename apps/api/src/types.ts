import type { Db } from "@bookit/db";

type Secrets = "DATABASE_URL" | "AUTH_SECRET" | "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "RESEND_API_KEY" | "COOKIE_DOMAIN" | "EMAIL_FROM";

/** Secrets come from .dev.vars locally and `wrangler secret put` in production. */
export interface Bindings extends Omit<Env, Secrets> {
  /** Production DB access (added to wrangler.jsonc at deploy time). */
  HYPERDRIVE?: Hyperdrive;
  /** Local development only, from .dev.vars. */
  DATABASE_URL?: string;
  /** Signs login sessions. Random, 32+ characters. */
  AUTH_SECRET: string;
  /** Google sign-in (SETUP_ACCOUNTS.md step 4). Without these, the Google button reports it's unavailable. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Email sending (SETUP_ACCOUNTS.md step 5). Without it, development shows the login code on screen. */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  /** Production: "bookit.vinaycode.com", so the web app and API share the login cookie. */
  COOKIE_DOMAIN?: string;
}

export type AppEnv = {
  Bindings: Bindings;
  Variables: { userId: string | null; db: Db };
};
