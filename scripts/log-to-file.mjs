/**
 * Runs a command and copies its output into dated log files (and to the screen as usual).
 *
 *   node scripts/log-to-file.mjs api -- npm run dev -w api
 *
 * Writes   logs/api-YYYY-MM-DD.log          everything, with the time on each line
 *          logs/api-errors-YYYY-MM-DD.log   only failures: errors, crashes, refused requests (4xx/5xx)
 *
 * API request lines (JSON from apps/api/src/request-log.ts) are rewritten readably:
 *   16:47:34  400 POST /shows/…/hold  invalid_seats  seats not on this screen: ZZ99  user=…  id=…  12 ms
 */
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const name = process.argv[2];
const dash = process.argv.indexOf("--");
if (!name || dash < 0) {
  console.error("Usage: node scripts/log-to-file.mjs <name> -- <command...>");
  process.exit(1);
}
const command = process.argv.slice(dash + 1).join(" ");
const dir = fileURLToPath(new URL("../logs/", import.meta.url));
mkdirSync(dir, { recursive: true });

const ist = (d = new Date()) => new Date(d.getTime() + 330 * 60_000).toISOString();
const day = () => ist().slice(0, 10);
const time = () => ist().slice(11, 19);
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g;

/** A request line from the API, made readable. Returns null for other lines. */
function readable(line) {
  const at = line.indexOf('{"ev":"request"');
  if (at < 0) return null;
  try {
    const r = JSON.parse(line.slice(at));
    return [
      `${r.status} ${r.method} ${r.path}`,
      r.error ?? "",
      r.why ?? "",
      r.user ? `user=${r.user}` : "",
      `id=${r.id}`,
      `${r.ms} ms`,
    ]
      .filter(Boolean)
      .join("  ");
  } catch {
    return null;
  }
}

const isFailure = (line) =>
  /^\s*[45]\d\d /.test(line) || /\b(error|exception|failed|uncaught|unhandled)\b|✘|\[ERROR\]/i.test(line);

function write(chunkText, fromStderr) {
  for (const raw of chunkText.split(/\r?\n/)) {
    const clean = raw.replace(ANSI, "").replace(/\r/g, "").trimEnd();
    if (!clean.trim()) continue;
    const text = readable(clean) ?? clean;
    const stamped = `${time()}  ${text}\n`;
    appendFileSync(`${dir}${name}-${day()}.log`, stamped);
    if (isFailure(text) || (fromStderr && /error/i.test(clean)))
      appendFileSync(`${dir}${name}-errors-${day()}.log`, stamped);
  }
}

appendFileSync(`${dir}${name}-${day()}.log`, `\n${time()}  ===== started: ${command} =====\n`);
const child = spawn(command, { shell: true, stdio: ["inherit", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "1" } });
let out = "";
let err = "";
// Write whole lines only; keep a partial line until the rest arrives.
const pump = (buf, chunk, stderr) => {
  const text = buf + chunk.toString();
  const cut = text.lastIndexOf("\n");
  if (cut >= 0) write(text.slice(0, cut), stderr);
  return cut >= 0 ? text.slice(cut + 1) : text;
};
child.stdout.on("data", (c) => {
  process.stdout.write(c);
  out = pump(out, c, false);
});
child.stderr.on("data", (c) => {
  process.stderr.write(c);
  err = pump(err, c, true);
});
const stop = () => child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => {
  if (out) write(out, false);
  if (err) write(err, true);
  appendFileSync(`${dir}${name}-${day()}.log`, `${time()}  ===== stopped (exit ${code ?? "signal"}) =====\n`);
  process.exit(code ?? 0);
});
