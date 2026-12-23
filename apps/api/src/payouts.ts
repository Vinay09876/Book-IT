/**
 * Theatre payouts: theatres get 100% of the ticket price (Book It keeps the convenience fee and
 * pays the gateway's charges from it), weekly, for the shows of each Monday–Sunday (India time).
 * Only confirmed bookings count: refunded and cancelled ones are never owed.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { schema as s } from "@bookit/db";
import type { PayoutWeek } from "@bookit/shared";
import { addDays, istToday, istToUtc, mondayOf } from "./dates";
import type { Db } from "./db";

/** Ticket money per theatre and week, for shows starting in [fromMonday, toMonday). */
export async function owedByWeek(db: Db, fromMonday: string, toMonday: string, theatreIds?: string[]) {
  const rows = await db
    .select({
      theatreId: s.shows.theatreId,
      weekStart: sql<string>`to_char(date_trunc('week', ${s.shows.startsAt} at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')`,
      amountPaise: sql<number>`sum(${s.bookings.ticketAmountPaise})::int`,
      tickets: sql<number>`sum(cardinality(${s.bookings.seatIds}))::int`,
    })
    .from(s.bookings)
    .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
    .where(
      and(
        eq(s.bookings.status, "confirmed"),
        // Counter sales were paid to the theatre directly: nothing to send for them.
        eq(s.bookings.channel, "online"),
        gte(s.shows.startsAt, istToUtc(fromMonday, "00:00")),
        lt(s.shows.startsAt, istToUtc(toMonday, "00:00")),
        theatreIds ? inArray(s.shows.theatreId, theatreIds) : undefined,
      ),
    )
    .groupBy(sql`1`, sql`2`);
  return rows;
}

export async function paidByWeek(db: Db, fromMonday: string, toMonday: string, theatreIds?: string[]) {
  return db
    .select()
    .from(s.payouts)
    .where(and(gte(s.payouts.weekStart, fromMonday), lt(s.payouts.weekStart, toMonday), theatreIds ? inArray(s.payouts.theatreId, theatreIds) : undefined));
}

/** The weeks to show: the current one and the `count - 1` before it, newest first. */
export function recentWeeks(count: number) {
  const thisMonday = mondayOf(istToday());
  return { from: addDays(thisMonday, -7 * (count - 1)), to: addDays(thisMonday, 7), thisMonday };
}

/** A week can be paid once it is over (from the next Monday, India time). */
export const weekComplete = (weekStart: string) => addDays(weekStart, 7) <= istToday();

/** Merges what is owed with what was paid into one row per theatre and week. */
export function mergeWeeks(
  owed: Awaited<ReturnType<typeof owedByWeek>>,
  paid: Awaited<ReturnType<typeof paidByWeek>>,
): Map<string, Map<string, PayoutWeek>> {
  const out = new Map<string, Map<string, PayoutWeek>>();
  const row = (theatreId: string, weekStart: string) => {
    const weeks = out.get(theatreId) ?? new Map<string, PayoutWeek>();
    out.set(theatreId, weeks);
    const w = weeks.get(weekStart) ?? { weekStart, tickets: 0, amountPaise: 0, complete: weekComplete(weekStart), paid: null };
    weeks.set(weekStart, w);
    return w;
  };
  for (const o of owed) Object.assign(row(o.theatreId, o.weekStart), { tickets: o.tickets, amountPaise: o.amountPaise });
  for (const p of paid)
    row(p.theatreId, p.weekStart).paid = {
      amountPaise: p.amountPaise,
      reference: p.reference,
      paidAt: p.paidAt.toISOString(),
      accountLast4: p.accountLast4,
    };
  return out;
}
