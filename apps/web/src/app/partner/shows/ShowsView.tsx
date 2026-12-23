"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { COUNTER_SALES_UNTIL_MIN, type CancelShowResult, type PartnerShow, type PartnerTheatre } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { ScrollRow } from "@/components/ScrollRow";
import { dateParts, formatTime } from "@/lib/format";
import { api, ApiError, errorMessage } from "@/lib/partner-api";
import { istToday, istYmd, nextDates, rupees } from "./dates";
import { DemandPricingFields, demandError, demandForm, demandRule, type DemandForm } from "./DemandPricingFields";

const DAYS = 14;

export function ShowsView() {
  const id = useSearchParams().get("theatre") ?? "";
  return <RequireSignIn title="Sign in to manage your shows">{() => <Schedule key={id} theatreId={id} />}</RequireSignIn>;
}

function Schedule({ theatreId }: { theatreId: string }) {
  const [theatre, setTheatre] = useState<PartnerTheatre | null>(null);
  const [shows, setShows] = useState<PartnerShow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [loadedAt, setLoadedAt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const dates = useMemo(() => nextDates(DAYS), []);
  const [date, setDate] = useState(istToday);

  useEffect(() => {
    const t = encodeURIComponent(theatreId);
    Promise.all([api<PartnerTheatre>(`/partner/theatres/${t}`), api<{ shows: PartnerShow[] }>(`/partner/theatres/${t}/shows?days=${DAYS}`)])
      .then(([th, s]) => {
        setTheatre(th);
        setShows(s.shows);
        setLoadedAt(Date.now());
      })
      .catch((e) => setError(errorMessage(e)));
  }, [theatreId, version]);

  const byDate = useMemo(() => {
    const m = new Map<string, PartnerShow[]>();
    // Cancelled shows stay listed only if customers had booked them (their refunds are shown).
    for (const s of shows ?? [])
      if (s.status === "scheduled" || s.sold > 0) m.set(istYmd(s.startsAt), [...(m.get(istYmd(s.startsAt)) ?? []), s]);
    return m;
  }, [shows]);

  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!theatre || !shows) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;

  const owner = theatre.role === "owner";
  const today = byDate.get(date) ?? [];
  const screens = theatre.screens.filter((s) => today.some((x) => x.screen.id === s.id));

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href={`/partner/theatre?id=${theatre.id}`} className="text-sm font-semibold text-accent-soft hover:text-white">
          ← {theatre.name}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-semibold text-white">Shows</h1>
          {owner && theatre.screens.length > 0 && (
            <Link
              href={`/partner/shows/new?theatre=${theatre.id}`}
              className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
            >
              Schedule shows
            </Link>
          )}
        </div>
        {theatre.status === "pending" && (
          <p className="rounded-2xl border border-warn/40 bg-panel p-4 text-sm text-warn-fg">
            You can schedule shows now. Customers will see them once Book It approves your theatre.
          </p>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm text-fg">
          {notice}
        </p>
      )}

      {theatre.screens.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-edge p-6">
          <p className="text-fg2">Add a screen with its seats first, then schedule shows on it.</p>
          <Link href={`/partner/screen?theatre=${theatre.id}`} className="font-semibold text-accent-soft hover:text-white">
            + Add a screen
          </Link>
        </div>
      ) : (
        <>
          <ScrollRow label="Date" role="tablist">
              {dates.map((d) => {
                const p = dateParts(d);
                const n = byDate.get(d)?.filter((s) => s.status === "scheduled").length ?? 0;
                return (
                  <button
                    key={d}
                    role="tab"
                    type="button"
                    aria-selected={d === date}
                    onClick={() => setDate(d)}
                    className="flex min-w-16 shrink-0 flex-col items-center rounded-xl border border-edge px-3 py-2 text-fg2 hover:border-accent aria-selected:border-accent aria-selected:bg-accent aria-selected:text-on-accent"
                  >
                    <span className="text-xs">{p.dow}</span>
                    <span className="font-display text-lg leading-tight font-semibold">{p.day}</span>
                    <span className="text-[11px] opacity-80">{n ? `${n} show${n > 1 ? "s" : ""}` : "None"}</span>
                  </button>
                );
              })}
          </ScrollRow>

          {today.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-edge p-6 text-fg2">No shows on this day yet.</p>
          ) : (
            <div className="flex flex-col gap-6">
              {screens.map((scr) => (
                <section key={scr.id} className="flex flex-col gap-3" aria-label={scr.name}>
                  <h2 className="font-semibold text-white">
                    {scr.name} <span className="font-normal text-muted">· {scr.capacity} seats</span>
                  </h2>
                  <ul className="flex flex-col gap-2">
                    {today
                      .filter((s) => s.screen.id === scr.id)
                      .map((s) => (
                        <ShowRow
                          key={s.id}
                          show={s}
                          owner={owner}
                          now={loadedAt}
                          onCancelled={(text) => {
                            setNotice(text);
                            setVersion((v) => v + 1);
                          }}
                          onPricesChanged={(text) => {
                            setNotice(text);
                            setVersion((v) => v + 1);
                          }}
                        />
                      ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function ShowRow({
  show: s,
  owner,
  now,
  onCancelled,
  onPricesChanged,
}: {
  show: PartnerShow;
  owner: boolean;
  now: number;
  onCancelled: (notice: string) => void;
  onPricesChanged: (notice: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CancelShowResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const started = new Date(s.startsAt).getTime() <= now;
  const cancelled = s.status === "cancelled";
  const counterOpen = !cancelled && now < new Date(s.startsAt).getTime() + COUNTER_SALES_UNTIL_MIN * 60_000;

  async function cancel() {
    const what = `${s.movie.title} at ${formatTime(s.startsAt)}`;
    const ask =
      s.sold > 0
        ? `Cancel ${what}?\n\n${plural(s.sold, "seat")} already sold. Online customers get a full refund (ticket price and convenience fee) and an email. Tickets sold at your counter must be refunded by you. This can't be undone.`
        : `Cancel ${what}? Customers won't be able to book it.`;
    if (!confirm(ask)) return;
    setBusy(true);
    setError(null);
    try {
      let r = await api<CancelShowResult>(`/partner/shows/${s.id}/cancel`, { method: "POST" });
      setProgress(r);
      // Refunds go out a few at a time; keep going while each round makes progress.
      while (r.remaining > 0) {
        const before = r.remaining;
        r = await api<CancelShowResult>(`/partner/shows/${s.id}/refunds`, { method: "POST" });
        setProgress(r);
        if (r.remaining >= before) break;
      }
      const counter = r.counterBookings
        ? ` ${plural(r.counterBookings, "counter sale")} ${r.counterBookings === 1 ? "was" : "were"} cancelled too: please refund ${r.counterBookings === 1 ? "that customer" : "those customers"} at your counter.`
        : "";
      onCancelled(
        (r.bookings === 0
          ? `${what} is cancelled.`
          : r.remaining === 0
            ? `${what} is cancelled. ${plural(r.bookings, "online customer")} refunded in full and emailed.`
            : `${what} is cancelled. ${plural(r.bookings - r.remaining, "online customer")} refunded so far; the other ${r.remaining} will be refunded automatically within a few hours.`) +
          counter,
      );
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <li
      className={`flex flex-col gap-3 rounded-2xl border border-edge bg-panel p-4 sm:flex-row sm:items-center sm:justify-between ${cancelled ? "opacity-70" : ""}`}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="font-semibold text-white">
          {formatTime(s.startsAt)} <span className="font-normal text-muted">– {formatTime(s.endsAt)}</span>
        </span>
        <span className={`truncate text-fg ${cancelled ? "line-through" : ""}`}>{s.movie.title}</span>
        <span className="text-sm text-muted">
          {s.language} · {s.format} ·{" "}
          {Object.entries(s.prices)
            .map(([k, p]) => `${k[0]!.toUpperCase()}${k.slice(1)} ${rupees(p)}`)
            .join(", ")}
        </span>
        {s.demandPricing && !cancelled && (
          <span className="text-sm text-accent-soft">
            Rises as seats sell:{" "}
            {s.demandPricing.steps.map((st) => `+${rupees(st.addPaise)} at ${st.soldPct}%`).join(", ")} (max{" "}
            {rupees(s.demandPricing.maxPaise)})
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        {cancelled ? (
          <span className="text-sm text-warn-fg">Cancelled · customers get full refunds</span>
        ) : (
          <span className="text-sm text-fg2">
            <span className="font-semibold text-white">{s.sold}</span> / {s.screen.capacity} sold
          </span>
        )}
        {counterOpen && !editing && !busy && (
          <Link
            href={`/partner/counter?show=${s.id}`}
            className="flex min-h-11 items-center rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-soft"
          >
            Sell at counter
          </Link>
        )}
        {owner && !started && !cancelled && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={busy}
            className="min-h-11 rounded-xl border border-edge px-4 text-sm font-semibold text-fg hover:border-accent disabled:opacity-60"
          >
            Edit prices
          </button>
        )}
        {owner && !started && !cancelled && !editing && (
          <button
            type="button"
            onClick={cancel}
            disabled={busy}
            className="min-h-11 rounded-xl border border-edge px-4 text-sm font-semibold text-fg hover:border-red-400 disabled:opacity-60"
          >
            {!busy
              ? "Cancel show"
              : progress && progress.bookings > 0
                ? `Refunding ${progress.bookings - progress.remaining} of ${progress.bookings}…`
                : "Cancelling…"}
          </button>
        )}
        {started && !cancelled && <span className="text-sm text-muted">Started</span>}
      </div>
      {editing && (
        <PriceEditor
          show={s}
          onClose={() => setEditing(false)}
          onSaved={(n) => {
            setEditing(false);
            onPricesChanged(n === 1 ? `New prices saved for ${s.movie.title} at ${formatTime(s.startsAt)}.` : `New prices saved for ${n} shows of ${s.movie.title}.`);
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300 sm:basis-full">
          {error}
        </p>
      )}
    </li>
  );
}

const label = (key: string) => `${key[0]!.toUpperCase()}${key.slice(1)}`;

/** Change a show's prices. Tickets already sold keep what the customer paid. */
function PriceEditor({ show: s, onClose, onSaved }: { show: PartnerShow; onClose: () => void; onSaved: (updated: number) => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries(s.prices).map(([k, p]) => [k, String(p / 100)])));
  const [later, setLater] = useState(false);
  const [demand, setDemand] = useState<DemandForm>(() => demandForm(s.demandPricing, Object.values(s.prices)));
  const [demandErr, setDemandErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const pricePaise = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Math.round(Number(v) * 100) || 0]));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError(null);
    setDemandErr(null);
    try {
      const r = await api<{ updated: number }>(`/partner/shows/${s.id}/prices`, {
        method: "PATCH",
        body: { prices: pricePaise, demandPricing: demandRule(demand), alsoLaterShows: later },
      });
      onSaved(r.updated);
    } catch (err) {
      const out: Record<string, string> = {};
      if (err instanceof ApiError) for (const d of err.details ?? []) if (d.path?.[0] === "prices") out[String(d.path[1])] ??= d.message;
      const dErr = demandError(err);
      setErrors(out);
      setDemandErr(dErr);
      setError(Object.keys(out).length || dErr ? null : errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3 border-t border-line pt-3 sm:basis-full" noValidate>
      <div className="flex flex-wrap gap-3">
        {Object.keys(values).map((k) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="text-sm text-fg2">{label(k)} (₹)</span>
            <input
              type="number"
              inputMode="decimal"
              min={10}
              max={5000}
              value={values[k]}
              onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
              aria-invalid={!!errors[k]}
              className="h-11 w-28 rounded-xl border border-edge bg-field px-3 text-fg aria-[invalid=true]:border-red-400"
            />
            {errors[k] && <span className="text-xs text-red-300">{errors[k]}</span>}
          </label>
        ))}
      </div>
      <DemandPricingFields value={demand} onChange={setDemand} prices={pricePaise} capacity={s.screen.capacity} error={demandErr} />
      <label className="flex min-h-11 items-center gap-3 text-sm text-fg">
        <input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} className="size-5 accent-accent" />
        Also apply these prices and price rises to every later show of {s.movie.title} on {s.screen.name}
      </label>
      <p className="text-sm text-muted">Customers who already booked keep the price they paid.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60">
          {busy ? "Saving…" : "Save prices"}
        </button>
        <button type="button" onClick={onClose} disabled={busy} className="min-h-11 px-3 text-sm font-semibold text-muted hover:text-white">
          Cancel
        </button>
        {error && (
          <span role="alert" className="text-sm text-red-300">
            {error}
          </span>
        )}
      </div>
    </form>
  );
}
