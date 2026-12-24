import type { Db } from "@bookit/db";

type Secrets = "HYPERDRIVE" | "DATABASE_URL" | "AUTH_SECRET" | "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "RESEND_API_KEY" | "COOKIE_DOMAIN" | "EMAIL_FROM" | "RAZORPAY_KEY_ID" | "RAZORPAY_KEY_SECRET" | "RAZORPAY_WEBHOOK_SECRET" | "RAZORPAY_API_URL";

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
  /** Razorpay (SETUP_ACCOUNTS.md step 6). Test keys start with rzp_test_. */
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  /** Set when the webhook is created in the Razorpay dashboard (production). */
  RAZORPAY_WEBHOOK_SECRET?: string;
  /** Development tests only: a fake Razorpay server. Ignored outside development. */
  RAZORPAY_API_URL?: string;
  /** Public API address for poster links. wrangler.jsonc in production, .dev.vars locally. */
  API_ORIGIN?: string;
  /** Movie posters (R2 bucket "bookit-posters", see routes/posters.ts). */
  POSTERS: R2Bucket;
  /** Production: "bookit.vinaycode.com", so the web app and API share the login cookie. */
  COOKIE_DOMAIN?: string;
}

export type AppEnv = {
  Bindings: Bindings;
  Variables: { userId: string | null; db: Db };
};
