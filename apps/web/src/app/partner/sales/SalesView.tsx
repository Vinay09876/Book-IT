"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { PartnerTheatre, SalesReport } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { dateParts, formatDay, formatTime } from "@/lib/format";
import { api, errorMessage } from "@/lib/partner-api";
import { addDays, istToday, rupees } from "../shows/dates";

type Range = { key: string; label: string; from: string; to: string };
function ranges(): Range[] {
  const t = istToday();
  const monthStart = `${t.slice(0, 8)}01`;
  return [
    { key: "today", label: "Today", from: t, to: t },
    { key: "yesterday", label: "Yesterday", from: addDays(t, -1), to: addDays(t, -1) },
    { key: "last7", label: "Last 7 days", from: addDays(t, -6), to: t },
    { key: "next7", label: "Next 7 days", from: t, to: addDays(t, 6) },
    { key: "month", label: "This month", from: monthStart, to: t },
  ];
}

const chip =
  "min-h-11 shrink-0 rounded-full border border-edge px-4 text-sm text-fg2 hover:border-accent aria-[pressed=true]:border-accent aria-[pressed=true]:bg-accent aria-[pressed=true]:font-semibold aria-[pressed=true]:text-on-accent";

export function SalesView() {
  const id = useSearchParams().get("theatre") ?? "";
  return <RequireSignIn title="Sign in to see your sales">{() => <Sales key={id} theatreId={id} />}</RequireSignIn>;
}

function Sales({ theatreId }: { theatreId: string }) {
  const [list] = useState(ranges);
  const [range, setRange] = useState(list[0]!);
  const [theatre, setTheatre] = useState<PartnerTheatre | null>(null);
  const [result, setResult] = useState<{ key: string; report?: SalesReport; error?: string } | null>(null);

  useEffect(() => {
    api<PartnerTheatre>(`/partner/theatres/${encodeURIComponent(theatreId)}`)
      .then(setTheatre)
      .catch((e) => setResult({ key: "", error: errorMessage(e) }));
  }, [theatreId]);
  useEffect(() => {
    const key = range.key;
    api<SalesReport>(`/partner/theatres/${encodeURIComponent(theatreId)}/sales?from=${range.from}&to=${range.to}`)
      .then((report) => setResult({ key, report }))
      .catch((e) => setResult({ key, error: errorMessage(e) }));
  }, [theatreId, range]);

  if (result?.error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{result.error}</p>;
  const report = result?.key === range.key ? result.report : undefined;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href={`/partner/theatre?id=${theatreId}`} className="text-sm font-semibold text-accent-soft hover:text-white">
          ← {theatre?.name ?? "Theatre"}
        </Link>
        <h1 className="font-display text-3xl font-semibold text-white">Sales</h1>
        <p className="text-sm text-muted">By show date. Ticket amounts include GST; Book It’s convenience fee is shown separately.</p>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Period">
        {list.map((r) => (
          <button key={r.key} type="button" aria-pressed={r.key === range.key} onClick={() => setRange(r)} className={chip}>
            {r.label}
          </button>
        ))}
      </div>

      {!report ? (
        <div className="h-64 animate-pulse rounded-2xl bg-panel" aria-busy="true" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Tickets sold" value={String(report.totals.tickets)} sub={`${report.totals.bookings} bookings`} />
            <Stat
              label="Ticket sales (your share)"
              value={rupees(report.totals.ticketPaise)}
              sub={
                report.totals.counterTickets
                  ? `Online ${rupees(report.totals.ticketPaise - report.totals.counterPaise)} · counter ${rupees(report.totals.counterPaise)}`
                  : undefined
              }
              highlight
            />
            <Stat
              label="Checked in"
              value={`${report.totals.checkedIn} / ${report.totals.tickets}`}
              sub={report.totals.tickets ? `${Math.round((report.totals.checkedIn / report.totals.tickets) * 100)}% arrived` : undefined}
            />
            <Stat
              label="Convenience fees (Book It)"
              value={rupees(report.totals.feePaise)}
              sub={report.totals.refunded ? `${report.totals.refunded} refunded` : undefined}
            />
          </div>

          {report.days.length > 1 && (
            <section className="flex flex-col gap-2" aria-labelledby="by-day">
              <h2 id="by-day" className="font-semibold text-white">
                By day
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {report.days.map((d) => {
                  const p = dateParts(d.date);
                  return (
                    <li key={d.date} className="flex items-center justify-between rounded-xl border border-edge bg-panel px-4 py-3 text-sm">
                      <span className="text-fg">
                        {p.dow} {p.day} {p.month}
                      </span>
                      <span className="text-fg2">
                        {d.tickets} {d.tickets === 1 ? "ticket" : "tickets"} · <span className="font-semibold text-white">{rupees(d.ticketPaise)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="flex flex-col gap-2" aria-labelledby="by-show">
            <h2 id="by-show" className="font-semibold text-white">
              Shows
            </h2>
            {report.shows.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-edge p-6 text-fg2">No shows in this period.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {report.shows.map((s) => (
                  <li key={s.id} className="flex flex-col gap-2 rounded-2xl border border-edge bg-panel p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-semibold text-white">{s.movieTitle}</span>
                        <span className="text-sm text-muted">
                          {formatDay(s.startsAt)}, {formatTime(s.startsAt)} · {s.screenName}
                          {s.status === "cancelled" && " · Cancelled"}
                        </span>
                      </div>
                      <span className="shrink-0 font-semibold text-white">{rupees(s.ticketPaise)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-raised" aria-hidden="true">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (s.tickets / Math.max(1, s.capacity)) * 100)}%` }} />
                    </div>
                    <span className="text-sm text-fg2">
                      {s.tickets} / {s.capacity} sold · {s.checkedIn} checked in
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {report.bookings.length > 0 && (
            <section className="flex flex-col gap-2" aria-labelledby="bookings">
              <h2 id="bookings" className="font-semibold text-white">
                Bookings
              </h2>
              <ul className="flex flex-col divide-y divide-line rounded-2xl border border-edge bg-panel">
                {report.bookings.map((b) => (
                  <li key={b.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-col">
                      <span className="font-mono font-semibold tracking-wider text-white">{b.ticketCode ?? "—"}</span>
                      <span className="truncate text-muted">
                        {b.show.movieTitle} · {formatDay(b.show.startsAt)}, {formatTime(b.show.startsAt)} · {b.show.screenName}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-fg2">{b.seats.join(", ")}</span>
                      <span className="font-semibold text-white">{rupees(b.ticketPaise)}</span>
                      {b.channel === "counter" && (
                        <span className="rounded-full border border-edge px-2 py-0.5 text-xs text-fg2">Counter</span>
                      )}
                      {b.status === "refunded" ? (
                        <span className="rounded-full border border-red-400/40 px-2 py-0.5 text-xs text-red-300">
                          {b.channel === "counter" ? "Show cancelled: refund at counter" : "Refunded"}
                        </span>
                      ) : b.checkedInAt ? (
                        <span className="rounded-full border border-emerald-400/40 px-2 py-0.5 text-xs text-emerald-300">
                          In at {formatTime(b.checkedInAt)}
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

function Stat({ label, value, sub, highlight }: { label: string; value: string; sub?: string; highlight?: boolean }) {
  return (
    <div className={`flex flex-col gap-1 rounded-2xl border bg-panel p-4 ${highlight ? "border-accent/60" : "border-edge"}`}>
      <span className="text-xs text-muted">{label}</span>
      <span className="font-display text-2xl font-semibold text-white tabular-nums">{value}</span>
      {sub && <span className="text-xs text-fg2">{sub}</span>}
    </div>
  );
}
