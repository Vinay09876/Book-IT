"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setSeatBackHandler } from "./seat-back";
import { useRouter } from "next/navigation";
import { loginHref } from "@/lib/session";
import { loadRazorpay, openRazorpay, type RazorpaySuccess } from "@/lib/razorpay";
import {
  MAX_SEATS_PER_BOOKING,
  SEAT_HOLD_MINUTES,
  effectivePrices,
  formatPaise,
  layoutSeatTypes,
  nextDemandStep,
  type DemandPricing,
  type CheckoutOrder,
  type HoldResult,
  type LiveSeatMessage,
  type SeatLayout,
  type ShowPrices,
  type ShowSeatState,
  STATEMENT_NAME,
} from "@bookit/shared";

/** Fallback refresh, used only while the live connection is down. */
const POLL_MS = 5000;
/** Keeps the live connection open through proxies and mobile networks. */
const PING_MS = 30_000;

/** Seats picked before signing in, restored when the user comes back from /login. */
const pendingKey = (showId: string) => `bookit.pendingSeats.${showId}`;

/** `prices`: what this hold will be charged per seat type (fixed when the seats were held). */
type Hold = { holdId: string; seatIds: string[]; expiresAt: number; prices?: ShowPrices };

export function SeatPicker({
  showId,
  layout,
  prices: basePrices,
  demandPricing,
  feePaise,
  description,
  apiUrl,
}: {
  showId: string;
  layout: SeatLayout;
  prices: ShowPrices;
  /** Optional: prices rise as the show fills up. */
  demandPricing: DemandPricing | null;
  /** Convenience fee per ticket. */
  feePaise: number;
  description: string;
  apiUrl: string;
}) {
  const [taken, setTaken] = useState<ShowSeatState["seats"]>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [hold, setHold] = useState<Hold | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const seatType = useMemo(() => layoutSeatTypes(layout), [layout]);
  const typeLabel = useMemo(() => new Map(layout.seatTypes.map((t) => [t.key, t.label])), [layout]);
  const router = useRouter();

  // Demand pricing: today's prices follow the seats sold so far; a hold keeps the price it got.
  const soldCount = useMemo(() => Object.values(taken).filter((v) => v === "sold").length, [taken]);
  const livePrices = useMemo(
    () => effectivePrices(basePrices, demandPricing, soldCount, seatType.size),
    [basePrices, demandPricing, soldCount, seatType],
  );
  const prices = hold?.prices ?? livePrices;
  const nextRise = hold ? null : nextDemandStep(basePrices, demandPricing, soldCount, seatType.size);

  // Seats picked before signing in come back after login.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(pendingKey(showId));
      if (saved) {
        sessionStorage.removeItem(pendingKey(showId));
        const ids = JSON.parse(saved) as string[];
        if (Array.isArray(ids) && ids.length) setTimeout(() => setPicked(ids.slice(0, MAX_SEATS_PER_BOOKING)), 0);
      }
    } catch {
      /* storage blocked: nothing to restore */
    }
  }, [showId]);

  const restored = useRef(false);
  const applyState = useCallback((state: ShowSeatState) => {
    setTaken(state.seats);
    setLoaded(true);
    // Seats someone else just took are removed from the selection.
    setPicked((p) => p.filter((id) => !state.seats[id]));
    // Seats still held from an earlier visit (e.g. the app closed during payment): show them once.
    if (!restored.current) {
      restored.current = true;
      if (state.mine.length) {
        setPicked((p) => (p.length ? p : state.mine));
        setMessage({
          tone: "info",
          text: `${[...state.mine].sort().join(", ")} ${state.mine.length > 1 ? "are" : "is"} still held for you from your last visit. Continue to pay, or tap seats to change.`,
        });
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/shows/${showId}/seats`, { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      applyState((await res.json()) as ShowSeatState);
    } catch {
      /* offline: keep the last known state */
    }
  }, [apiUrl, showId, applyState]);

  // Live updates: the server pushes every change. Reconnects automatically (1s, 2s, 4s… up to 30s).
  const live = useRef(false);
  useEffect(() => {
    let ws: WebSocket | null = null;
    let me: string | null = null;
    let stopped = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      ws = new WebSocket(`${apiUrl.replace(/^http/, "ws")}/shows/${showId}/live`);
      ws.onopen = () => {
        retry = 0;
        live.current = true;
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send("ping"), PING_MS);
      };
      ws.onmessage = (e) => {
        if (e.data === "pong") return;
        const msg = JSON.parse(String(e.data)) as LiveSeatMessage;
        if (msg.type === "hello") {
          me = msg.me;
          return;
        }
        const seats: ShowSeatState["seats"] = {};
        const mine: string[] = [];
        for (const id of msg.sold) seats[id] = "sold";
        for (const [id, tag] of Object.entries(msg.held)) {
          if (me && tag === me) mine.push(id);
          else seats[id] = "held";
        }
        applyState({ seats, mine });
      };
      ws.onclose = () => {
        live.current = false;
        clearInterval(ping);
        if (!stopped) reconnect = setTimeout(connect, Math.min(30_000, 1000 * 2 ** retry++));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearInterval(ping);
      clearTimeout(reconnect);
      ws?.close();
    };
  }, [apiUrl, showId, applyState]);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => {
      if (!live.current && document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  const toggle = (id: string) => {
    if (paying) return; // locked while the payment window is open
    if (hold) unhold(); // tapping a seat after Continue means "change my seats"
    setMessage(null);
    setPicked((p) => {
      if (p.includes(id)) return p.filter((x) => x !== id);
      if (p.length >= MAX_SEATS_PER_BOOKING) {
        setMessage({ tone: "info", text: `You can book up to ${MAX_SEATS_PER_BOOKING} seats at a time.` });
        return p;
      }
      return [...p, id];
    });
  };

  const total = picked.reduce((sum, id) => sum + (prices[seatType.get(id) ?? ""] ?? 0), 0);

  async function holdSeats() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${apiUrl}/shows/${showId}/hold`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seatIds: picked }),
      });
      if (res.status === 401) {
        try {
          sessionStorage.setItem(pendingKey(showId), JSON.stringify(picked));
        } catch {}
        router.push(loginHref(`/shows/${showId}`));
        return;
      }
      const data = (await res.json()) as HoldResult | { error: string };
      if ("ok" in data && data.ok) {
        setHold({ holdId: data.holdId, seatIds: data.seatIds, expiresAt: data.expiresAt, prices: data.prices });
      } else if ("reason" in data && data.reason === "unavailable") {
        setPicked((p) => p.filter((id) => !data.unavailable.includes(id)));
        setMessage({ tone: "error", text: `Sorry, ${data.unavailable.join(", ")} just got taken. Please pick other seats.` });
      } else if ("error" in data && data.error === "show_unavailable") {
        setMessage({ tone: "error", text: "This show has already started or is no longer available." });
      } else {
        setMessage({ tone: "error", text: "Couldn't hold these seats. Please try again." });
      }
      void refresh();
    } catch {
      setMessage({ tone: "error", text: "Network problem. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const clearHold = useCallback(() => {
    setHold(null);
    setMessage({ tone: "info", text: "Your hold expired. Select seats again to continue." });
    void refresh();
  }, [refresh]);

  async function releaseHold() {
    if (!hold) return;
    await fetch(`${apiUrl}/shows/${showId}/hold/${hold.holdId}`, { method: "DELETE", credentials: "include" }).catch(() => {});
    setHold(null);
    void refresh();
  }

  const [paying, setPaying] = useState(false);

  /** Give the held seats back (in the background) and return to choosing seats; the selection stays. */
  const unhold = useCallback(() => {
    setHold((h) => {
      if (h) void fetch(`${apiUrl}/shows/${showId}/hold/${h.holdId}`, { method: "DELETE", credentials: "include" }).catch(() => {});
      return null;
    });
    setTimeout(() => void refresh(), 300);
  }, [apiUrl, showId, refresh]);

  // Back (phone button or header arrow) while seats are held returns to choosing seats instead of
  // leaving: holding adds one marked history entry, and going back from it releases the hold.
  // Only our own marked entry is ever removed, so Back never goes further than the user asked
  // (the payment window may add entries of its own).
  const pushed = useRef(false);
  const payingRef = useRef(false);
  const holdRef = useRef<Hold | null>(null);
  useEffect(() => {
    payingRef.current = paying;
    holdRef.current = hold;
  }, [paying, hold]);
  const onOurEntry = () => !!(window.history.state as { bookitHold?: boolean } | null)?.bookitHold;
  useEffect(() => {
    if (hold && !pushed.current) {
      pushed.current = true;
      window.history.pushState({ bookitHold: true }, "", window.location.href);
    } else if (!hold && pushed.current) {
      pushed.current = false; // hold ended another way: drop our entry if it's the current one
      if (onOurEntry()) window.history.back();
    }
  }, [hold]);
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current || onOurEntry()) return; // still on our entry (e.g. the payment window closed)
      pushed.current = false;
      if (!payingRef.current) unhold(); // never drop seats mid-payment
    };
    window.addEventListener("popstate", onPop);
    setSeatBackHandler(() => {
      if (payingRef.current) return true; // finish or close the payment first
      if (!pushed.current || !onOurEntry()) return false;
      window.history.back();
      return true;
    });
    // Leaving the page (or closing it) gives the seats back, unless a payment is in progress.
    const release = () => {
      const h = holdRef.current;
      if (!h || payingRef.current) return;
      holdRef.current = null;
      void fetch(`${apiUrl}/shows/${showId}/hold/${h.holdId}`, { method: "DELETE", credentials: "include", keepalive: true }).catch(() => {});
    };
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pagehide", release);
      setSeatBackHandler(null);
      release();
    };
  }, [unhold, apiUrl, showId]);

  /** Payment done: reset this page and open the ticket in its place, so Back skips the paid seat page. */
  const openBooking = (bookingId: string) => {
    pushed.current = false; // the ticket replaces this page; keep history as it is
    holdRef.current = null; // seats are sold now: nothing to give back
    setHold(null);
    setPicked([]);
    setPaying(false);
    setMessage(null);
    router.replace(`/bookings/${bookingId}`);
  };

  // A phone browser can restore this page from memory after a payment: load it fresh instead.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => e.persisted && location.reload();
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  async function pay() {
    if (!hold) return;
    setPaying(true);
    setMessage(null);
    const stop = (text?: string, tone: "error" | "info" = "error") => {
      setPaying(false);
      if (text) setMessage({ tone, text });
    };
    try {
      const res = await fetch(`${apiUrl}/bookings`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ showId, holdId: hold.holdId }),
      });
      if (res.status === 401) {
        router.push(loginHref(`/shows/${showId}`));
        return;
      }
      const data = (await res.json().catch(() => ({}))) as CheckoutOrder & { error?: string };
      if (!res.ok) {
        if (data.error === "hold_expired") {
          clearHold();
          return stop();
        }
        if (data.error === "payments_unavailable") return stop("Payments aren't switched on yet (Razorpay keys missing).");
        return stop("Couldn't start the payment. Please try again.");
      }

      await loadRazorpay();
      const rzp = openRazorpay({
        key: data.keyId,
        order_id: data.orderId,
        amount: data.amountPaise,
        currency: data.currency,
        name: "Book It",
        description,
        prefill: { email: data.prefill.email, name: data.prefill.name ?? undefined },
        theme: { color: "#5b8cff" },
        // Close the payment window when the seat hold runs out.
        timeout: Math.max(60, Math.floor((data.expiresAt - Date.now()) / 1000)),
        handler: async (resp: RazorpaySuccess) => {
          setMessage({ tone: "info", text: "Payment received. Confirming your seats…" });
          try {
            const v = await fetch(`${apiUrl}/bookings/${data.bookingId}/verify`, {
              method: "POST",
              credentials: "include",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(resp),
            });
            // Whatever happened (confirmed, or refunded because the seats were lost), the booking page explains it.
            if (v.ok || v.status === 409) openBooking(data.bookingId);
            else stop("We couldn't confirm the payment yet. Check My bookings in a minute; if it doesn't appear, the amount is refunded.");
          } catch {
            openBooking(data.bookingId);
          }
        },
        modal: { ondismiss: () => stop("Payment cancelled. Your seats are still held, so you can try again.", "info") },
      });
      rzp.on("payment.failed", (resp) =>
        setMessage({ tone: "error", text: `Payment failed${resp.error.description ? `: ${resp.error.description}` : ""}. You can try again.` }),
      );
      rzp.open();
    } catch {
      stop("Network problem. Check your connection and try again.");
    }
  }

  // A category heading (Classic / Premium / Recliner) above the first row of each type.
  const rowType = (i: number) => layout.rows[i]?.cells.find((c) => c)?.type ?? "";
  const rows = layout.rows.map((row, i) => ({
    row,
    heading: i === 0 || rowType(i) !== rowType(i - 1) ? rowType(i) : null,
  }));

  // Per-category breakdown for the summary.
  const breakdown = layout.seatTypes
    .map((t) => {
      const seats = picked.filter((id) => seatType.get(id) === t.key).sort();
      return { key: t.key, label: t.label, seats, amount: seats.length * (prices[t.key] ?? 0) };
    })
    .filter((b) => b.seats.length);

  const summary = (
    <Summary
      picked={picked}
      breakdown={breakdown}
      total={total}
      feePaise={feePaise}
      nextRise={nextRise}
      hold={hold}
      busy={busy}
      paying={paying}
      onPay={pay}
      message={message}
      onContinue={holdSeats}
      onRelease={releaseHold}
      onExpire={clearHold}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col lg:flex-row lg:items-start lg:gap-8 lg:px-6 lg:py-6">
      <section aria-label="Seat map" className="flex min-w-0 flex-1 flex-col lg:rounded-2xl lg:border lg:border-line lg:bg-panel/40">
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 px-4 pt-4 text-xs text-fg2" aria-hidden="true">
          <Legend className="border-[1.5px] border-accent">Available</Legend>
          <Legend className="bg-accent">Selected</Legend>
          <Legend className="bg-sold">Unavailable</Legend>
        </div>

        <div className="overflow-x-auto px-3 pt-6 pb-8">
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-1.5" aria-busy={!loaded}>
            <svg viewBox="0 0 320 36" className="mb-4 w-72 sm:w-96" aria-hidden="true">
              <path d="M10 30 Q160 0 310 30" fill="none" stroke="#5B8CFF" strokeWidth="4" strokeLinecap="round" />
              <path d="M10 30 Q160 0 310 30" fill="none" stroke="#5B8CFF" strokeWidth="14" strokeLinecap="round" opacity="0.12" />
              <text x="160" y="34" textAnchor="middle" fill="#9AA8C4" fontSize="9" letterSpacing="3">
                SCREEN THIS WAY
              </text>
            </svg>

            {rows.map(({ row, heading }) => (
              <div key={row.label} className="flex flex-col items-start gap-1.5">
                {heading && (
                  <div className="flex items-center gap-2 pt-4 pb-1.5">
                    <span className="text-[11px] font-semibold tracking-wider text-fg2 uppercase">
                      {typeLabel.get(heading) ?? heading}
                    </span>
                    <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] font-semibold text-accent-soft">
                      {formatPaise(prices[heading] ?? 0)}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className="w-4 text-center text-[10px] font-medium text-muted">{row.label}</span>
                  <div className="flex gap-1 sm:gap-1.5">
                    {row.cells.map((cell, i) => {
                      if (!cell) return <span key={`gap-${i}`} className="w-4 sm:w-6" aria-hidden="true" />;
                      const status = taken[cell.id];
                      const isPicked = picked.includes(cell.id);
                      const unavailable = !!status && !isPicked;
                      const num = cell.id.slice(row.label.length);
                      return (
                        <button
                          key={cell.id}
                          type="button"
                          onClick={() => toggle(cell.id)}
                          disabled={unavailable || paying}
                          aria-pressed={isPicked}
                          aria-label={`Row ${row.label} seat ${num}, ${typeLabel.get(cell.type) ?? cell.type}${unavailable ? ", unavailable" : ""}`}
                          className={`relative h-7 w-6 rounded-t-lg rounded-b-sm text-[9px] font-semibold transition-colors sm:h-8 sm:w-7 sm:text-[10px] ${
                            unavailable
                              ? "cursor-not-allowed bg-sold text-transparent"
                              : isPicked
                                ? "bg-accent text-on-accent shadow-[0_0_12px_rgba(91,140,255,0.45)]"
                                : "border-[1.5px] border-accent/80 text-accent-soft hover:bg-accent/20"
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                  <span className="w-4 text-center text-[10px] font-medium text-muted">{row.label}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Desktop: summary beside the map. Mobile: sticky bar at the bottom. */}
      <aside className="sticky top-6 hidden w-80 shrink-0 rounded-2xl border border-line bg-panel p-5 lg:block">{summary}</aside>
      <div className="sticky bottom-0 border-t border-line bg-panel px-4 pt-3 pb-5 lg:hidden">{summary}</div>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <i className={`h-4 w-3.5 rounded-t-md rounded-b-sm ${className}`} />
      {children}
    </span>
  );
}

function Summary({
  picked,
  breakdown,
  total,
  feePaise,
  nextRise,
  hold,
  busy,
  paying,
  onPay,
  message,
  onContinue,
  onRelease,
  onExpire,
}: {
  picked: string[];
  breakdown: { key: string; label: string; seats: string[]; amount: number }[];
  total: number;
  feePaise: number;
  nextRise: { seatsLeft: number; risePaise: number } | null;
  hold: Hold | null;
  busy: boolean;
  paying: boolean;
  onPay: () => void;
  message: { tone: "error" | "info"; text: string } | null;
  onContinue: () => void;
  onRelease: () => void;
  onExpire: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="hidden font-display text-lg font-semibold text-white lg:block">Your seats</h2>

      {/* Breakdown (desktop only; mobile keeps the bar compact) */}
      <div className="hidden flex-col gap-2 lg:flex">
        {breakdown.length === 0 ? (
          <p className="text-sm text-muted">Tap seats on the map to select them. Up to {MAX_SEATS_PER_BOOKING} per booking.</p>
        ) : (
          breakdown.map((b) => (
            <div key={b.key} className="flex items-start justify-between gap-3 text-sm">
              <div className="flex flex-col">
                <span className="text-fg">
                  {b.label} × {b.seats.length}
                </span>
                <span className="text-xs text-muted">{b.seats.join(", ")}</span>
              </div>
              <span className="text-fg">{formatPaise(b.amount)}</span>
            </div>
          ))
        )}
        <div className="my-1 border-t border-line" />
      </div>

      {nextRise && nextRise.seatsLeft <= 30 && (
        <p className="text-xs text-accent-soft">
          Filling fast: prices go up by {formatPaise(nextRise.risePaise)} after {nextRise.seatsLeft} more{" "}
          {nextRise.seatsLeft === 1 ? "seat is" : "seats are"} sold.
        </p>
      )}

      {message && (
        <p role="status" className={`text-sm ${message.tone === "error" ? "text-warn-fg" : "text-fg2"}`}>
          {message.text}
        </p>
      )}

      {hold ? (
        <HeldPanel
          hold={hold}
          total={total}
          fee={feePaise * hold.seatIds.length}
          paying={paying}
          onPay={onPay}
          onRelease={onRelease}
          onExpire={onExpire}
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 lg:flex-col lg:items-stretch">
            <div className="flex min-w-0 flex-col lg:flex-row lg:items-baseline lg:justify-between">
              <span className="truncate text-sm text-muted lg:text-fg2">
                <span className="lg:hidden">
                  {picked.length ? `${picked.length} seat${picked.length > 1 ? "s" : ""} · ${[...picked].sort().join(", ")}` : "Tap seats to select"}
                </span>
                <span className="hidden lg:inline">Total</span>
              </span>
              <span className="font-display text-2xl font-bold text-white">{formatPaise(total)}</span>
            </div>
            <button
              type="button"
              onClick={onContinue}
              disabled={!picked.length || busy}
              className="min-h-12 rounded-xl bg-accent px-7 font-semibold text-on-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:bg-edge disabled:text-muted lg:w-full"
            >
              {busy ? "Holding…" : "Continue"}
            </button>
          </div>
          <span className="text-[11px] text-muted">
            {feePaise > 0 ? `+ ${formatPaise(feePaise)} convenience fee per ticket. ` : ""}Seats are held for{" "}
            {SEAT_HOLD_MINUTES} minutes while you pay. Your bank statement shows the payment as “{STATEMENT_NAME}” (Book It).
          </span>
        </>
      )}
    </div>
  );
}

function HeldPanel({
  hold,
  total,
  fee,
  paying,
  onPay,
  onRelease,
  onExpire,
}: {
  hold: Hold;
  total: number;
  fee: number;
  paying: boolean;
  onPay: () => void;
  onRelease: () => void;
  onExpire: () => void;
}) {
  const [left, setLeft] = useState(() => Math.max(0, hold.expiresAt - Date.now()));
  useEffect(() => {
    const t = setInterval(() => {
      const ms = Math.max(0, hold.expiresAt - Date.now());
      setLeft(ms);
      if (ms === 0) onExpire();
    }, 1000);
    return () => clearInterval(t);
  }, [hold.expiresAt, onExpire]);

  const mm = Math.floor(left / 60000);
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");

  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        <dt className="text-fg2">Tickets ({[...hold.seatIds].sort().join(", ")})</dt>
        <dd className="text-right text-fg">{formatPaise(total)}</dd>
        {fee > 0 && (
          <>
            <dt className="text-fg2">Convenience fee</dt>
            <dd className="text-right text-fg">{formatPaise(fee)}</dd>
          </>
        )}
        <dt className="font-semibold text-white">To pay</dt>
        <dd className="text-right font-display text-lg font-bold text-white">{formatPaise(total + fee)}</dd>
      </dl>
      <button
        type="button"
        onClick={onPay}
        disabled={paying}
        className="min-h-12 rounded-xl bg-accent px-7 font-semibold text-on-accent hover:bg-accent-soft disabled:cursor-wait disabled:opacity-60"
      >
        {paying ? "Opening payment…" : `Pay ${formatPaise(total + fee)}`}
      </button>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted" aria-live="polite">
          Seats held for <span className="font-semibold text-white tabular-nums">{mm}:{ss}</span>
        </span>
        <button type="button" onClick={onRelease} disabled={paying} className="min-h-11 text-accent-soft hover:underline disabled:opacity-50">
          Change seats
        </button>
      </div>
    </div>
  );
}
