/** India-time date helpers for the scheduler (dates are "YYYY-MM-DD", times "HH:MM"). */
const IST_MS = 330 * 60_000;

export const istToday = () => new Date(Date.now() + IST_MS).toISOString().slice(0, 10);
export const istYmd = (iso: string) => new Date(new Date(iso).getTime() + IST_MS).toISOString().slice(0, 10);
export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const nextDates = (n: number, from = istToday()) => Array.from({ length: n }, (_, i) => addDays(from, i));

export const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** "18:30" -> "6:30 pm" */
export function time12(hhmm: string) {
  const m = toMin(hhmm);
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
