import type { Db } from "@bookit/db";

/** DATABASE_URL is local-only, so it is optional here even though wrangler types it from .dev.vars. */
export interface Bindings extends Omit<Env, "DATABASE_URL"> {
  /** Production DB access (added to wrangler.jsonc at deploy time). */
  HYPERDRIVE?: Hyperdrive;
  /** Local development only, from .dev.vars. */
  DATABASE_URL?: string;
}

export type AppEnv = {
  Bindings: Bindings;
  Variables: { userId: string | null; db: Db };
};
