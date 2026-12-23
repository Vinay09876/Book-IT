/** India-time date helpers. The database stores UTC; days, weeks and reports follow India time. */
export const MIN = 60_000;
export const DAY = 24 * 60 * MIN;
const IST = 330 * MIN;

/** A wall-clock date and time in India as a UTC Date. */
export const istToUtc = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);
/** Today's date in India, YYYY-MM-DD. */
export const istToday = () => new Date(Date.now() + IST).toISOString().slice(0, 10);
/** The India date of a moment. */
export const istDate = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** The Monday of the week a date falls in. */
export function mondayOf(ymd: string) {
  const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((dow + 6) % 7));
}
