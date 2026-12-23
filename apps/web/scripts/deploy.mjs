/**
 * Build and deploy the website to Cloudflare (bookit.vinaycode.com).
 * NEXT_PUBLIC_API_URL is baked into the browser code at build time, so it must point at the
 * live API here (apps/web/.env.local points at localhost for development and would win otherwise).
 */
import { execSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

// Test posters (npm run posters) belong to the film producers: never publish them.
const posters = new URL("../public/posters/", import.meta.url);
if (existsSync(posters) && readdirSync(posters).length) {
  console.error("Stop: apps/web/public/posters has test posters. Move them out before deploying (real posters go to R2).");
  process.exit(1);
}

// LAUNCH SWITCH: set to true (then deploy) to let Google index the site. See src/lib/seo.ts.
const ALLOW_INDEXING = false;
const env = {
  ...process.env,
  NEXT_PUBLIC_API_URL: "https://api.bookit.vinaycode.com",
  NEXT_PUBLIC_ALLOW_INDEXING: String(ALLOW_INDEXING),
};
for (const cmd of ["npx opennextjs-cloudflare build", "npx opennextjs-cloudflare deploy"]) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}
