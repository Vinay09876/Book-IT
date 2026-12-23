"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  COUNTER_PAYMENT_METHODS,
  COUNTER_SALES_UNTIL_MIN,
  MAX_SEATS_PER_BOOKING,
  effectivePrices,
  formatPaise,
  layoutSeatTypes,
  type CounterPaymentMethod,
  type CounterSaleResult,
  type CounterShow,
  type HoldResult,
  type PartnerShow,
  type ShowSeatState,
} from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { TicketQr } from "@/components/TicketQr";
import { formatDay, formatTime } from "@/lib/format";
import { api, ApiError, errorMessage, fieldErrors } from "@/lib/partner-api";
import { API_URL } from "@/lib/session";

const POLL_MS = 4000;
const METHOD_LABEL: Record<CounterPaymentMethod, string> = { cash: "Cash", upi: "UPI", card: "Card" };
const field = "min-h-12 w-full rounded-xl border border-edge bg-field px-4 text-fg focus:border-accent aria-[invalid=true]:border-red-400";
const chip =
  "min-h-11 rounded-full border border-edge px-5 text-sm text-fg2 hover:border-accent aria-[pressed=true]:border-accent aria-[pressed=true]:bg-accent aria-[pressed=true]:font-semibold aria-[pressed=true]:text-on-accent";

export function CounterView() {
  const params = useSearchParams();
  const showId = params.get("show") ?? "";
  const theatreId = params.get("theatre") ?? "";
  return (
    <RequireSignIn title="Sign in to sell tickets">
      {() => (showId ? <Counter key={showId} showId={showId} /> : <PickShow key={theatreId} theatreId={theatreId} />)}
    </RequireSignIn>
  );
}

/** Today's and tomorrow's shows that are still on sale at the counter. */
function PickShow({ theatreId }: { theatreId: string }) {
  const [shows, setShows] = useState<PartnerShow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    api<{ shows: PartnerShow[] }>(`/partner/theatres/${encodeURIComponent(theatreId)}/shows?days=2`)
      .then((r) => setShows(r.shows))
      .catch((e) => setError(errorMessage(e)));
  }, [theatreId]);

  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!shows) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;
  const open = shows.filter(
    (s) => s.status === "scheduled" && now < new Date(s.startsAt).getTime() + COUNTER_SALES_UNTIL_MIN * 60_000,
  );

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href={`/partner/theatre?id=${theatreId}`} className="text-sm font-semibold text-accent-soft hover:text-white">
          ← Theatre
        </Link>
        <h1 className="font-display text-3xl font-semibold text-white">Sell tickets</h1>
        <p className="text-fg2">For customers paying at your counter. Pick the show.</p>
      </div>
      {open.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-edge p-6 text-fg2">No shows on sale today or tomorrow.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {open.map((s) => (
            <li key={s.id}>
              <Link
                href={`/partner/counter?show=${s.id}`}
                className="flex items-center justify-between gap-4 rounded-2xl border border-edge bg-panel p-4 hover:border-accent"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold text-white">
                    {formatTime(s.startsAt)} <span className="font-normal text-muted">· {formatDay(s.startsAt)}</span>
                  </span>
                  <span className="truncate text-fg">{s.movie.title}</span>
                  <span className="text-sm text-muted">
                    {s.screen.name} · {s.language} · {s.format}
                  </span>
                </span>
                <span className="shrink-0 text-sm text-fg2">
                  {s.screen.capacity - s.sold} left
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type Hold = { holdId: string; seatIds: string[]; expiresAt: number; prices: Record<string, number> };

function Counter({ showId }: { showId: string }) {
  const [show, setShow] = useState<CounterShow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState<ShowSeatState["seats"]>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [hold, setHold] = useState<Hold | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [method, setMethod] = useState<CounterPaymentMethod>("cash");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [checkIn, setCheckIn] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sold, setSold] = useState<CounterSaleResult | null>(null);

  useEffect(() => {
    api<CounterShow>(`/partner/shows/${encodeURIComponent(showId)}/counter`)
      .then(setShow)
      .catch((e) => setError(errorMessage(e)));
  }, [showId]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/shows/${showId}/seats`, { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      const state = (await res.json()) as ShowSeatState;
      setTaken(state.seats);
      // Seats someone else just took drop out of the selection (unless they're in our hold).
      setPicked((p) => p.filter((id) => !state.seats[id]));
    } catch {
      /* try again on the next tick */
    }
  }, [showId]);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  // A hold that runs out gives its seats back.
  useEffect(() => {
    if (!hold) return;
    const t = setTimeout(() => {
      setHold(null);
      setMessage("The seats were held too long and were given back. Select them again.");
      void refresh();
    }, Math.max(0, hold.expiresAt - Date.now()));
    return () => clearTimeout(t);
  }, [hold, refresh]);

  const seatType = useMemo(() => (show ? layoutSeatTypes(show.layout) : new Map<string, string>()), [show]);
  const soldCount = useMemo(() => Object.values(taken).filter((v) => v === "sold").length, [taken]);
  const livePrices = useMemo(
    () => (show ? effectivePrices(show.prices, show.demandPricing, soldCount, seatType.size) : {}),
    [show, soldCount, seatType],
  );
  const prices = hold?.prices ?? livePrices;
  const seats = hold?.seatIds ?? picked;
  const total = seats.reduce((sum, id) => sum + (prices[seatType.get(id) ?? ""] ?? 0), 0);

  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!show) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;

  const toggle = (id: string) => {
    if (hold || busy) return;
    setMessage(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_SEATS_PER_BOOKING ? p : [...p, id]));
  };

  async function holdSeats() {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<Extract<HoldResult, { ok: true }>>(`/partner/shows/${showId}/hold`, { method: "POST", body: { seatIds: picked } });
      setHold({ holdId: r.holdId, seatIds: r.seatIds, expiresAt: r.expiresAt, prices: r.prices ?? livePrices });
    } catch (e) {
      setMessage(errorMessage(e));
      void refresh();
    } finally {
      setBusy(false);
    }
  }

  async function release() {
    if (!hold) return;
    const h = hold;
    setHold(null);
    await api(`/partner/shows/${showId}/hold/${h.holdId}`, { method: "DELETE" }).catch(() => {});
    void refresh();
  }

  async function sell() {
    if (!hold) return;
    setBusy(true);
    setMessage(null);
    setErrors({});
    try {
      const r = await api<CounterSaleResult>(`/partner/shows/${showId}/counter-sale`, {
        method: "POST",
        body: { holdId: hold.holdId, paymentMethod: method, customerName: name, customerPhone: phone, checkIn },
      });
      setSold(r);
      setHold(null);
      setPicked([]);
      setName("");
      setPhone("");
      void refresh();
    } catch (e) {
      setErrors(fieldErrors(e));
      setMessage(errorMessage(e));
      if (e instanceof ApiError && e.code !== "invalid_body") {
        setHold(null);
        void refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <div className="flex flex-col gap-1">
      <Link href={`/partner/counter?theatre=${show.theatreId}`} className="text-sm font-semibold text-accent-soft hover:text-white">
        ← Other shows
      </Link>
      <h1 className="font-display text-2xl font-semibold text-white sm:text-3xl">{show.movieTitle}</h1>
      <p className="text-fg2">
        {formatDay(show.startsAt)}, {formatTime(show.startsAt)} · {show.screenName} · {show.language} · {show.format}
      </p>
    </div>
  );

  if (sold)
    return (
      <>
        {header}
        <section className="flex flex-col items-center gap-4 rounded-2xl border border-emerald-400/40 bg-panel p-6 text-center" aria-label="Ticket">
          <p className="font-semibold text-emerald-300">Sold · {formatPaise(sold.totalPaise)}</p>
          <TicketQr ticketCode={sold.ticketCode} className="size-56 rounded-xl bg-white" />
          <p className="font-mono text-2xl font-bold tracking-widest text-white">{sold.ticketCode}</p>
          <p className="text-fg">Seats {[...sold.seats].sort().join(", ")}</p>
          <p className="text-sm text-muted">
            {sold.checkedIn
              ? "Marked as checked in: the customer can go straight in."
              : "Let the customer photograph this code, or write it down. The gate scans it like an online ticket."}
          </p>
          <button
            type="button"
            onClick={() => setSold(null)}
            className="min-h-12 rounded-xl bg-accent px-7 font-semibold text-on-accent hover:bg-accent-soft"
          >
            Sell more tickets
          </button>
        </section>
      </>
    );

  if (!show.open)
    return (
      <>
        {header}
        <p className="rounded-2xl border border-warn/40 bg-panel p-4 text-warn-fg">
          {show.status === "cancelled" ? "This show was cancelled." : "Counter sales for this show have closed."}
        </p>
      </>
    );

  const rowType = (i: number) => show.layout.rows[i]?.cells.find((c) => c)?.type ?? "";
  const typeLabel = new Map(show.layout.seatTypes.map((t) => [t.key, t.label]));
  const left = seatType.size - Object.keys(taken).length;

  return (
    <>
      {header}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <section aria-label="Seat map" className="min-w-0 flex-1 overflow-x-auto rounded-2xl border border-line bg-panel/40 px-3 py-4">
          <p className="mb-2 text-center text-xs text-muted">
            Screen this way · {left} {left === 1 ? "seat" : "seats"} free
          </p>
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-1.5">
            {show.layout.rows.map((row, i) => (
              <div key={row.label} className="flex flex-col items-start gap-1.5">
                {(i === 0 || rowType(i) !== rowType(i - 1)) && (
                  <span className="pt-3 text-[11px] font-semibold tracking-wider text-fg2 uppercase">
                    {typeLabel.get(rowType(i)) ?? rowType(i)} · {formatPaise(prices[rowType(i)] ?? 0)}
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <span className="w-4 text-center text-[10px] text-muted">{row.label}</span>
                  <div className="flex gap-1 sm:gap-1.5">
                    {row.cells.map((cell, j) => {
                      if (!cell) return <span key={`gap-${j}`} className="w-4 sm:w-6" aria-hidden="true" />;
                      const mine = seats.includes(cell.id);
                      const unavailable = !!taken[cell.id] && !mine;
                      const num = cell.id.slice(row.label.length);
                      return (
                        <button
                          key={cell.id}
                          type="button"
                          onClick={() => toggle(cell.id)}
                          disabled={unavailable || !!hold}
                          aria-pressed={mine}
                          aria-label={`Row ${row.label} seat ${num}${unavailable ? ", taken" : ""}`}
                          className={`h-8 w-7 rounded-t-lg rounded-b-sm text-[10px] font-semibold ${
                            unavailable
                              ? "cursor-not-allowed bg-sold text-transparent"
                              : mine
                                ? "bg-accent text-on-accent"
                                : "border-[1.5px] border-accent/80 text-accent-soft hover:bg-accent/20"
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside className="flex w-full shrink-0 flex-col gap-3 rounded-2xl border border-line bg-panel p-4 lg:sticky lg:top-6 lg:w-80">
          <p className="text-sm text-fg2">
            {seats.length ? `${seats.length} seat${seats.length > 1 ? "s" : ""}: ${[...seats].sort().join(", ")}` : "Tap seats to select them."}
          </p>
          <p className="font-display text-3xl font-bold text-white">{formatPaise(total)}</p>
          {message && (
            <p role="alert" className="text-sm text-warn-fg">
              {message}
            </p>
          )}
          {!hold ? (
            <button
              type="button"
              onClick={holdSeats}
              disabled={!picked.length || busy}
              className="min-h-12 rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:bg-edge disabled:text-muted"
            >
              {busy ? "Holding…" : "Hold these seats"}
            </button>
          ) : (
            <>
              <p className="text-sm text-fg">
                Seats held until {formatTime(new Date(hold.expiresAt).toISOString())}. Collect{" "}
                <strong className="text-white">{formatPaise(total)}</strong>, then issue the ticket.
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Paid by">
                {COUNTER_PAYMENT_METHODS.map((m) => (
                  <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={chip}>
                    {METHOD_LABEL[m]}
                  </button>
                ))}
              </div>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer name (optional)"
                aria-label="Customer name (optional)"
                maxLength={80}
                className={field}
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile number (optional)"
                aria-label="Mobile number (optional)"
                inputMode="tel"
                aria-invalid={!!errors.customerPhone}
                className={field}
              />
              {errors.customerPhone && <span className="text-sm text-red-300">{errors.customerPhone}</span>}
              <label className="flex min-h-11 items-center gap-3 text-sm text-fg">
                <input type="checkbox" checked={checkIn} onChange={(e) => setCheckIn(e.target.checked)} className="size-5 accent-accent" />
                Customer is going in now (mark as checked in)
              </label>
              <button
                type="button"
                onClick={sell}
                disabled={busy}
                className="min-h-12 rounded-xl bg-emerald-500 px-6 font-semibold text-black hover:bg-emerald-400 disabled:opacity-60"
              >
                {busy ? "Issuing…" : `Paid ${formatPaise(total)} · issue ticket`}
              </button>
              <button
                type="button"
                onClick={release}
                disabled={busy}
                className="min-h-11 text-sm font-semibold text-muted hover:text-white"
              >
                Change seats
              </button>
            </>
          )}
          <p className="text-xs text-muted">No convenience fee at the counter. Your theatre keeps this money: it isn’t part of Book It payouts.</p>
        </aside>
      </div>
    </>
  );
}
