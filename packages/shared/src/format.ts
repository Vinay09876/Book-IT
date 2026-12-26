/** Date, time and poster helpers used by the website and the mobile app. */
import { APP_TIMEZONE } from "./constants";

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

/** Stable colour pair per movie (background + accent), used for designed placeholder posters. */
export function posterPalette(seed: string) {
  const palettes = [
    { bg: "#13234A", accent: "#7FA6FF" },
    { bg: "#2A1C47", accent: "#C4A1FF" },
    { bg: "#0F3540", accent: "#5FD4C8" },
    { bg: "#3B1A24", accent: "#FF8FA3" },
    { bg: "#1D3326", accent: "#8FDB9B" },
    { bg: "#3A2711", accent: "#F2B860" },
    { bg: "#1B2547", accent: "#A9C3FF" },
    { bg: "#33163A", accent: "#F59BE0" },
  ];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palettes[h % palettes.length]!;
}
