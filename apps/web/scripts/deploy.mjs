/**
 * Build and deploy the website to Cloudflare (bookit.vinaycode.com).
 * NEXT_PUBLIC_API_URL is baked into the browser code at build time, so it must point at the
 * live API here (apps/web/.env.local points at localhost for development and would win otherwise).
 */
import { execSync } from "node:child_process";

const env = { ...process.env, NEXT_PUBLIC_API_URL: "https://api.bookit.vinaycode.com" };
for (const cmd of ["npx opennextjs-cloudflare build", "npx opennextjs-cloudflare deploy"]) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}
