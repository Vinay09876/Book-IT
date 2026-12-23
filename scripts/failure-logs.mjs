/**
 * Writes the failed API requests saved in the database (last 14 days) into a file.
 *
 *   npm run logs:failures            the LIVE site's failures  → logs/live/failures-YYYY-MM-DD.log
 *   npm run logs:failures -- test    the test database's       → logs/failures-test-YYYY-MM-DD.log
 *
 * Read-only: nothing in the database changes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = fileURLToPath(new URL("../", import.meta.url));
process.loadEnvFile(`${root}packages/db/.env`);
const test = process.argv[2] === "test";
const url = test ? process.env.DATABASE_URL : process.env.LIVE_DATABASE_URL;
if (!url) {
  console.error(`${test ? "DATABASE_URL" : "LIVE_DATABASE_URL"} is missing from packages/db/.env`);
  process.exit(1);
}
const sql = postgres(url, { onnotice: () => {} });
try {
  const rows = await sql`
    select l.*, u.email from request_logs l left join users u on u.id = l.user_id
    order by l.created_at desc limit 2000`;
  const ist = (d) => new Date(d.getTime() + 330 * 60_000).toISOString().replace("T", " ").slice(0, 19);
  const text = rows
    .map((r) =>
      [
        `${ist(r.created_at)}  ${r.status} ${r.method} ${r.path}  ${r.error_code ?? ""}`.trimEnd(),
        r.message && `    why:  ${r.message}`,
        `    who:  ${r.email ?? (r.user_id ? r.user_id : "not signed in")}    request id: ${r.request_id}    ${r.duration_ms} ms`,
        r.detail && r.detail.replace(/^/gm, "    | "),
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
  const out = test ? `${root}logs/` : `${root}logs/live/`;
  mkdirSync(out, { recursive: true });
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const file = `${out}failures${test ? "-test" : ""}-${day}.log`;
  writeFileSync(file, `${rows.length} failed requests (newest first), saved ${ist(new Date())} IST\n\n${text}\n`);
  console.log(`${rows.length} failures written to ${file.slice(root.length)}`);
} finally {
  await sql.end();
}
