"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MAX_SEATS_PER_BOOKING,
  SEAT_HOLD_MINUTES,
  formatPaise,
  layoutSeatTypes,
  type HoldResult,
  type SeatLayout,
  type ShowPrices,
  type ShowSeatState,
} from "@bookit/shared";

/** How often the seat map refreshes while open. WebSocket push replaces this later. */
const POLL_MS = 5000;

/**
 * TEMPORARY until sign-in exists: a random id per browser, sent as x-dev-user.
 * The API only accepts it in development.
 */
function devUserId() {
  try {
    let id = localStorage.getItem("bookit.devUser");
    if (!id) {
      id = `dev-${crypto.randomUUID()}`;
      localStorage.setItem("bookit.devUser", id);
    }
    return id;
  } catch {
    return "dev-anonymous";
  }
}

type Hold = { holdId: string; seatIds: string[]; expiresAt: number };

export function SeatPicker({
  showId,
  layout,
  prices,
  apiUrl,
}: {
  showId: string;
  layout: SeatLayout;
  prices: ShowPrices;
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
  const headers = useCallback(() => ({ "content-type": "application/json", "x-dev-user": devUserId() }), []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/shows/${showId}/seats`, { headers: headers(), cache: "no-store" });
      if (!res.ok) return;
      const state = (await res.json()) as ShowSeatState;
      setTaken(state.seats);
      setLoaded(true);
      // Seats someone else just took are removed from the selection.
      setPicked((p) => p.filter((id) => !state.seats[id]));
      if (state.mine.length) setPicked((p) => (p.length ? p : state.mine));
    } catch {
      /* offline: keep the last known state */
    }
  }, [apiUrl, showId, headers]);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  const toggle = (id: string) => {
    if (hold) return; // selection is locked while holding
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
        headers: headers(),
        body: JSON.stringify({ seatIds: picked }),
      });
      if (res.status === 401) {
        setMessage({ tone: "info", text: "Please sign in to continue. (Sign-in is coming in the next update.)" });
        return;
      }
      const data = (await res.json()) as HoldResult | { error: string };
      if ("ok" in data && data.ok) {
        setHold({ holdId: data.holdId, seatIds: data.seatIds, expiresAt: data.expiresAt });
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
    await fetch(`${apiUrl}/shows/${showId}/hold/${hold.holdId}`, { method: "DELETE", headers: headers() }).catch(() => {});
    setHold(null);
    void refresh();
  }

  // A category heading (Classic / Premium / Recliner) above the first row of each type.
  const rowType = (i: number) => layout.rows[i]?.cells.find((c) => c)?.type ?? "";
  const rows = layout.rows.map((row, i) => ({
    row,
    heading: i === 0 || rowType(i) !== rowType(i - 1) ? rowType(i) : null,
  }));

  return (
    <>
      <div className="flex justify-center gap-5 px-4 py-3 text-xs text-fg2" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <i className="size-3.5 rounded border-[1.5px] border-accent" />
          Available
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3.5 rounded bg-accent" />
          Selected
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3.5 rounded bg-sold" />
          Unavailable
        </span>
      </div>

      <main className="flex-1 overflow-x-auto px-3 pb-6">
        <div className="mx-auto flex w-max min-w-full flex-col items-center gap-1.5" aria-busy={!loaded}>
          <div className="mb-3 flex w-64 flex-col items-center gap-1">
            <div className="h-1 w-full rounded bg-accent" />
            <span className="text-[10px] tracking-[0.2em] text-muted">SCREEN THIS WAY</span>
          </div>

          {rows.map(({ row, heading }) => (
            <div key={row.label} className="flex flex-col items-start gap-1.5">
              {heading && (
                <div className="pt-3 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">
                  {typeLabel.get(heading) ?? heading} · {formatPaise(prices[heading] ?? 0)}
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="w-4 text-center text-[10px] text-muted">{row.label}</span>
                <div className="flex gap-1">
                  {row.cells.map((cell, i) => {
                    if (!cell) return <span key={`gap-${i}`} className="size-6 sm:size-7" aria-hidden="true" />;
                    const status = taken[cell.id];
                    const isPicked = picked.includes(cell.id);
                    const unavailable = !!status && !isPicked;
                    const num = cell.id.slice(row.label.length);
                    return (
                      <button
                        key={cell.id}
                        type="button"
                        onClick={() => toggle(cell.id)}
                        disabled={unavailable || (!!hold && !isPicked)}
                        aria-pressed={isPicked}
                        aria-label={`Row ${row.label} seat ${num}, ${typeLabel.get(cell.type) ?? cell.type}${unavailable ? ", unavailable" : ""}`}
                        className={`size-6 rounded text-[9px] font-semibold sm:size-7 sm:text-[10px] ${
                          unavailable
                            ? "cursor-not-allowed bg-sold text-transparent"
                            : isPicked
                              ? "bg-accent text-on-accent"
                              : "border-[1.5px] border-accent text-accent-soft hover:bg-accent/20"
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
      </main>

      <footer className="sticky bottom-0 border-t border-line bg-panel">
        <div className="mx-auto flex max-w-4xl flex-col gap-2 px-4 pt-3 pb-5">
          {message && (
            <p role="status" className={`text-sm ${message.tone === "error" ? "text-warn-fg" : "text-fg2"}`}>
              {message.text}
            </p>
          )}
          {hold ? (
            <HeldPanel hold={hold} total={total} onRelease={releaseHold} onExpire={clearHold} />
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm text-muted">
                    {picked.length
                      ? `${picked.length} seat${picked.length > 1 ? "s" : ""} · ${[...picked].sort().join(", ")}`
                      : "Tap seats to select"}
                  </span>
                  <span className="font-display text-2xl font-bold text-white">{formatPaise(total)}</span>
                </div>
                <button
                  type="button"
                  onClick={holdSeats}
                  disabled={!picked.length || busy}
                  className="min-h-12 rounded-xl bg-accent px-7 font-semibold text-on-accent disabled:cursor-not-allowed disabled:bg-edge disabled:text-muted"
                >
                  {busy ? "Holding…" : "Continue"}
                </button>
              </div>
              <span className="text-[11px] text-muted">
                Seats are held for {SEAT_HOLD_MINUTES} minutes while you pay. Fees shown at checkout.
              </span>
            </>
          )}
        </div>
      </footer>
    </>
  );
}

function HeldPanel({
  hold,
  total,
  onRelease,
  onExpire,
}: {
  hold: Hold;
  total: number;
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
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm text-fg2">
            Held: {[...hold.seatIds].sort().join(", ")} · {formatPaise(total)}
          </span>
          <span className="font-display text-2xl font-bold text-white" aria-live="polite">
            {mm}:{ss}
          </span>
        </div>
        <button
          type="button"
          onClick={onRelease}
          className="min-h-12 rounded-xl border border-edge px-5 font-medium text-fg2 hover:border-accent"
        >
          Change seats
        </button>
      </div>
      <span className="text-[11px] text-muted">
        Your seats are reserved for you. Payment is the next step (coming in the next update).
      </span>
    </div>
  );
}
