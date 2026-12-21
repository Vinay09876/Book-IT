import { createMiddleware } from "hono/factory";
import { createDb, type Db } from "@bookit/db";
import type { AppEnv } from "./types";

/**
 * Gives each request a DB client: c.get("db").
 * Production: Hyperdrive (pooled, cached connection setup). Local: DATABASE_URL from .dev.vars.
 * The connection is closed after the response is sent.
 */
export const withDb = createMiddleware<AppEnv>(async (c, next) => {
  // Local development talks to Neon directly; production goes through Hyperdrive.
  const url =
    c.env.ENVIRONMENT === "development" && c.env.DATABASE_URL
      ? c.env.DATABASE_URL
      : (c.env.HYPERDRIVE?.connectionString ?? c.env.DATABASE_URL);
  if (!url) throw new Error("No database configured (HYPERDRIVE binding or DATABASE_URL).");
  const db = createDb(url);
  c.set("db", db);
  try {
    await next();
  } finally {
    c.executionCtx.waitUntil(db.$client.end({ timeout: 5 }));
  }
});

export type { Db };
