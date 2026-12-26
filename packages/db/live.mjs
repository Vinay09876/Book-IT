/**
 * Run one database script against the LIVE database (real customers) instead of the test one.
 *
 *   npm run db:live -- migrate                 apply new migrations to the live database
 *   npm run db:live -- make-admin you@x.com    give an account the admin role
 *   npm run db:live -- cities | synopses
 *   npm run db:live -- live-demo               one labelled demo theatre + a week of shows (run again to extend)
 *   npm run db:live -- pause-demo              take the demo and sample theatres off the site
 *
 * Seeding and the unlabelled sample theatres/shows are refused: they are only ever for the test database.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));

process.loadEnvFile(`${here}.env`);
const [script, ...args] = process.argv.slice(2);
const allowed = ["migrate", "make-admin", "cities", "synopses", "live-demo", "pause-demo"];
if (!script || !allowed.includes(script)) {
  console.error(`Usage: npm run db:live -- <${allowed.join(" | ")}> [args]\n(seed, demo-theatres and extend-shows are test-only and never run on the live database)`);
  process.exit(1);
}
if (!process.env.LIVE_DATABASE_URL) {
  console.error("LIVE_DATABASE_URL is missing from packages/db/.env");
  process.exit(1);
}
console.log(`\n⚠  LIVE database: running "${script}"${args.length ? ` ${args.join(" ")}` : ""}\n`);
const r = spawnSync("npm", ["run", script, ...(args.length ? ["--", ...args] : [])], {
  stdio: "inherit",
  shell: true,
  cwd: here,
  env: { ...process.env, DATABASE_URL: process.env.LIVE_DATABASE_URL },
});
process.exit(r.status ?? 1);
