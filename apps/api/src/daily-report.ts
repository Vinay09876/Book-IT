/**
 * 8 AM (India) email to every theatre owner: yesterday's ticket sales and today's shows.
 * Runs from the daily cron (wrangler.jsonc). Theatres with no shows yesterday or today get nothing.
 * Note: Resend's free plan sends 100 emails a day, so this fits about 80 theatres alongside tickets.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { createDb, schema as s } from "@bookit/db";
import { APP_TIMEZONE } from "@bookit/shared";
import { addDays, DAY, istToday, istToUtc } from "./dates";
import { dailyReportEmail, emailConfigured, sendBatch, type DailyReport } from "./email";
import type { Bindings } from "./types";

const time = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

export async function dailyReports(env: Bindings) {
  if (!emailConfigured(env)) return;
  const url =
    env.ENVIRONMENT === "development" && env.DATABASE_URL ? env.DATABASE_URL : (env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL);
  if (!url) return;
  const db = createDb(url);
  try {
    const today = istToday();
    const yesterday = addDays(today, -1);
    const start = istToUtc(yesterday, "00:00");
    const midnight = istToUtc(today, "00:00");

    const shows = await db
      .select({
        id: s.shows.id,
        theatreId: s.shows.theatreId,
        startsAt: s.shows.startsAt,
        movie: s.movies.title,
        screen: s.screens.name,
        capacity: s.screens.capacity,
      })
      .from(s.shows)
      .innerJoin(s.theatres, eq(s.theatres.id, s.shows.theatreId))
      .innerJoin(s.movies, eq(s.movies.id, s.shows.movieId))
      .innerJoin(s.screens, eq(s.screens.id, s.shows.screenId))
      .where(
        and(
          eq(s.theatres.status, "active"),
          eq(s.shows.status, "scheduled"),
          gte(s.shows.startsAt, start),
          lt(s.shows.startsAt, new Date(midnight.getTime() + DAY)),
        ),
      )
      .orderBy(s.shows.startsAt);
    if (!shows.length) return console.log("daily report: no shows");

    const theatreIds = [...new Set(shows.map((x) => x.theatreId))];
    const [sales, owners] = await Promise.all([
      db
        .select({
          showId: s.bookings.showId,
          tickets: sql<number>`sum(cardinality(${s.bookings.seatIds}))::int`,
          amountPaise: sql<number>`sum(${s.bookings.ticketAmountPaise})::int`,
          checkedIn: sql<number>`coalesce(sum(cardinality(${s.bookings.seatIds})) filter (where ${s.bookings.checkedInAt} is not null), 0)::int`,
        })
        .from(s.bookings)
        .where(and(eq(s.bookings.status, "confirmed"), inArray(s.bookings.showId, shows.map((x) => x.id))))
        .groupBy(s.bookings.showId),
      db
        .select({ theatreId: s.theatres.id, name: s.theatres.name, email: s.users.email })
        .from(s.theatreMembers)
        .innerJoin(s.theatres, eq(s.theatres.id, s.theatreMembers.theatreId))
        .innerJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
        .where(and(eq(s.theatreMembers.role, "owner"), inArray(s.theatreMembers.theatreId, theatreIds))),
    ]);
    const bySale = new Map(sales.map((x) => [x.showId, x]));

    const panelUrl = `${env.WEB_ORIGINS.split(",")[0]!.trim()}/partner`;
    const emails = owners.map((o) => {
      const mine = shows.filter((x) => x.theatreId === o.theatreId);
      const past = mine.filter((x) => x.startsAt < midnight);
      const report: DailyReport = {
        to: o.email,
        theatreName: o.name,
        dateLabel: day.format(new Date(`${yesterday}T00:00:00Z`)),
        yesterday: { shows: past.length, tickets: 0, amountPaise: 0, checkedIn: 0 },
        today: mine
          .filter((x) => x.startsAt >= midnight)
          .map((x) => ({ time: time.format(x.startsAt), movie: x.movie, screen: x.screen, sold: bySale.get(x.id)?.tickets ?? 0, capacity: x.capacity })),
        panelUrl,
      };
      for (const x of past) {
        const sale = bySale.get(x.id);
        report.yesterday.tickets += sale?.tickets ?? 0;
        report.yesterday.amountPaise += sale?.amountPaise ?? 0;
        report.yesterday.checkedIn += sale?.checkedIn ?? 0;
      }
      return dailyReportEmail(report);
    });
    // A local test run must never email real theatre owners: only test accounts get it there.
    const dev = env.ENVIRONMENT === "development";
    const sent = await sendBatch(env, dev ? emails.filter((e) => e.to.endsWith("@example.com")) : emails);
    console.log(`daily report: ${sent} of ${emails.length} emails sent`);
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}
