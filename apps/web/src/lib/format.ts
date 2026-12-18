import { APP_TIMEZONE } from "@bookit/shared";

const time = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, hour: "numeric", minute: "2-digit" });
const dayLong = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, weekday: "short", day: "numeric", month: "short" });

/** "6:30 pm" */
export const formatTime = (iso: string) => time.format(new Date(iso));
/** "Fri, 19 Dec" */
export const formatDay = (iso: string) => dayLong.format(new Date(iso));

/** For a YYYY-MM-DD date: { dow: "Fri", day: "19", month: "Dec" } (no timezone shift). */
export function dateParts(ymd: string) {
  const d = new Date(`${ymd}T12:00:00Z`);
  return {
    dow: d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }),
    day: String(d.getUTCDate()),
    month: d.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }),
  };
}

/** 148 -> "2h 28m" */
export function formatDuration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

/** Stable dark tint per movie, used until a poster is uploaded. */
export function posterTint(seed: string) {
  const tints = ["#1B2E5E", "#2A1F4A", "#123B45", "#3A1E28", "#1E3A2F", "#3B2A14", "#202B52", "#2E1B3E"];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tints[h % tints.length]!;
}
