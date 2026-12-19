import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * as schema from "./schema";

/**
 * Create a DB client. In Workers, pass `env.HYPERDRIVE.connectionString`.
 * Create it per request: Hyperdrive does the pooling, so the client stays cheap.
 */
export function createDb(connectionString: string) {
  const client = postgres(connectionString, {
    // One connection per request; concurrent queries are pipelined over it (no extra handshakes).
    max: 1,
    // Hyperdrive / pgbouncer-style poolers don't support prepared statements across connections.
    prepare: false,
    fetch_types: false,
  });
  return drizzle(client, { schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;
