/** Shared by the partner and admin payout pages. */
const d = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
const dt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const day = (ymd: string, add = 0) => new Date(Date.parse(`${ymd}T00:00:00Z`) + add * 86_400_000);

/** "14 Dec – 20 Dec" for the week starting on that Monday. */
export const weekLabel = (monday: string) => `${d.format(day(monday))} – ${d.format(day(monday, 6))}`;
/** The Monday the week is paid on. */
export const payDay = (monday: string) => d.format(day(monday, 7));
export const paidOn = (iso: string) => dt.format(new Date(iso));
