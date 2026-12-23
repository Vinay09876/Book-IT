/**
 * Runs after `npm install`: makes sure the logs/ folders exist, so log files appear there
 * as soon as you run `npm run dev`, `npm run logs:live` or `npm run logs:failures`.
 * Never fails the install.
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

try {
  const root = fileURLToPath(new URL("..", import.meta.url));
  mkdirSync(`${root}logs/live`, { recursive: true });
} catch (e) {
  console.warn("Could not create the logs folder:", e.message);
}
