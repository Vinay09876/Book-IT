/**
 * Records the LIVE site's logs into files while it runs (Cloudflare "wrangler tail": free, read-only).
 *
 *   npm run logs:live            API + website
 *   npm run logs:live -- api     only the API      (or: web)
 *
 * Writes   logs/live/api-YYYY-MM-DD.log, logs/live/web-YYYY-MM-DD.log     every request
 *          logs/live/api-errors-…, logs/live/web-errors-…                 only failures, with crash details
 *
 * Stop with Ctrl+C. Cloudflare streams logs only while this runs; failures from before are kept
 * in the database for 14 days: npm run logs:failures
 */
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = `${root}logs/live/`;
mkdirSync(dir, { recursive: true });
const which = process.argv[2];
const targets = [
  { name: "api", worker: "bookit-api", cwd: `${root}apps/api` },
  { name: "web", worker: "bookit-web", cwd: `${root}apps/web` },
].filter((t) => !which || t.name === which);

const ist = (ms) => new Date(ms + 330 * 60_000).toISOString();
const msgText = (m) => (Array.isArray(m) ? m : [m]).map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");

/** One Cloudflare event → readable lines; `failed` decides the errors file. */
function format(ev) {
  const at = ist(ev.eventTimestamp ?? Date.now());
  const req = ev.event?.request;
  const status = ev.event?.response?.status;
  const lines = [];
  let failed = ev.outcome !== "ok" || (status ?? 0) >= 400 || (ev.exceptions?.length ?? 0) > 0;

  // The API writes its own summary line per request (apps/api/src/request-log.ts): prefer it.
  let summary = null;
  const extra = [];
  for (const l of ev.logs ?? []) {
    const text = msgText(l.message);
    if (text.startsWith('{"ev":"request"')) {
      try {
        const r = JSON.parse(text);
        summary = [`${r.status} ${r.method} ${r.path}`, r.error, r.why, r.user && `user=${r.user}`, `id=${r.id}`, `${r.ms} ms`].filter(Boolean).join("  ");
        if (r.status >= 400) failed = true;
        continue;
      } catch {
        /* fall through */
      }
    }
    if (text.startsWith('{"ev":"web_error"')) failed = true;
    if (l.level === "error") failed = true;
    extra.push(`    [${l.level}] ${text}`);
  }
  if (!summary) {
    if (req) summary = `${status ?? "-"} ${req.method} ${new URL(req.url).pathname}${new URL(req.url).search}`;
    else if (ev.event?.cron) summary = `cron ${ev.event.cron}`;
    else summary = ev.eventType ?? "event";
  }
  lines.push(`${at.slice(11, 19)}  ${summary}${ev.outcome && ev.outcome !== "ok" ? `  outcome=${ev.outcome}` : ""}`);
  lines.push(...extra);
  for (const x of ev.exceptions ?? []) lines.push(`    !! ${x.name}: ${x.message}${x.stack ? `\n${x.stack.replace(/^/gm, "       ")}` : ""}`);
  return { day: at.slice(0, 10), text: lines.join("\n") + "\n", failed };
}

/** wrangler prints JSON objects one after another (possibly across lines): split them by brace depth. */
function jsonStream(onObject) {
  let buf = "";
  let depth = 0;
  let inStr = false;
  let esc = false;
  let start = -1;
  return (chunk) => {
    for (const ch of chunk) {
      buf += ch;
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === "{") {
        if (depth === 0) start = buf.length - 1;
        depth++;
      } else if (ch === "}" && depth > 0) {
        depth--;
        if (depth === 0) {
          const text = buf.slice(start);
          buf = "";
          try {
            onObject(JSON.parse(text));
          } catch {
            /* not an event */
          }
        }
      }
    }
    if (depth === 0) buf = "";
  };
}

for (const t of targets) {
  const child = spawn("npx wrangler tail " + t.worker + " --format json", { cwd: t.cwd, shell: true, stdio: ["ignore", "pipe", "pipe"] });
  const feed = jsonStream((ev) => {
    const f = format(ev);
    appendFileSync(`${dir}${t.name}-${f.day}.log`, f.text);
    if (f.failed) {
      appendFileSync(`${dir}${t.name}-errors-${f.day}.log`, f.text);
      process.stdout.write(`[${t.name}] ${f.text}`);
    }
  });
  child.stdout.setEncoding("utf8").on("data", feed);
  child.stderr.setEncoding("utf8").on("data", (d) => {
    if (/error|fail/i.test(d)) process.stderr.write(`[${t.name}] ${d}`);
  });
  child.on("exit", (code) => console.log(`[${t.name}] log stream ended (${code}). Run again to continue.`));
  console.log(`Recording ${t.worker} → logs/live/${t.name}-<date>.log (failures also in ${t.name}-errors-<date>.log)`);
}
console.log("Failures are also shown here as they happen. Press Ctrl+C to stop.\n");
