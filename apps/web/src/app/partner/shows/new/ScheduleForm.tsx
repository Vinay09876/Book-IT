"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  MAX_SHOWS_PER_REQUEST,
  SCHEDULE_DAYS_AHEAD,
  SHOW_FORMATS,
  SHOW_GAP_MIN,
  type PartnerTheatre,
  type ScheduleResult,
  type SchedulableMovie,
  type SeatLayout,
} from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { dateParts, formatDay, formatDuration, formatTime } from "@/lib/format";
import { api, errorMessage, fieldErrors } from "@/lib/partner-api";
import { addDays, fromMin, istToday, nextDates, time12, toMin } from "../dates";
import { DemandPricingFields, demandError, demandForm, demandRule, type DemandForm } from "../DemandPricingFields";

/** Starting prices (₹) per seat type; the owner changes them. */
const DEFAULT_PRICE: Record<string, number> = { classic: 150, premium: 220, recliner: 350, sofa: 450 };
const SKIP_TEXT = { past: "too soon or in the past", too_far: `more than ${SCHEDULE_DAYS_AHEAD} days ahead`, clash: "clashes with" } as const;

const chip =
  "min-h-11 rounded-full border border-edge px-4 text-sm text-fg2 hover:border-accent aria-[pressed=true]:border-accent aria-[pressed=true]:bg-accent aria-[pressed=true]:font-semibold aria-[pressed=true]:text-on-accent";
const field = "min-h-12 w-full rounded-xl border border-edge bg-field px-4 text-fg focus:border-accent aria-[invalid=true]:border-red-400";

export function ScheduleForm() {
  const id = useSearchParams().get("theatre") ?? "";
  return <RequireSignIn title="Sign in to schedule shows">{() => <Loader key={id} theatreId={id} />}</RequireSignIn>;
}

function Loader({ theatreId }: { theatreId: string }) {
  const [data, setData] = useState<{ theatre: PartnerTheatre; movies: SchedulableMovie[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([api<PartnerTheatre>(`/partner/theatres/${encodeURIComponent(theatreId)}`), api<{ movies: SchedulableMovie[] }>("/partner/movies")])
      .then(([theatre, m]) => setData({ theatre, movies: m.movies }))
      .catch((e) => setError(errorMessage(e)));
  }, [theatreId]);
  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!data) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;
  return <Form theatre={data.theatre} movies={data.movies} />;
}

function Form({ theatre, movies }: { theatre: PartnerTheatre; movies: SchedulableMovie[] }) {
  const back = `/partner/shows?theatre=${theatre.id}`;
  const [movieId, setMovieId] = useState("");
  const movie = movies.find((m) => m.id === movieId);
  const [language, setLanguage] = useState("");
  const [format, setFormat] = useState<(typeof SHOW_FORMATS)[number]>("2D");
  const [screenId, setScreenId] = useState(theatre.screens.length === 1 ? theatre.screens[0]!.id : "");
  const [seatTypes, setSeatTypes] = useState<SeatLayout["seatTypes"] | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [demand, setDemand] = useState<DemandForm>(() => demandForm(null));
  const [demandErr, setDemandErr] = useState<string | null>(null);
  const [dates, setDates] = useState<string[]>([]);
  const [times, setTimes] = useState<string[]>([]);
  const [newTime, setNewTime] = useState("");
  const [extraDate, setExtraDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ScheduleResult | null>(null);

  const today = useMemo(() => istToday(), []);
  const chipDates = useMemo(() => nextDates(14, today), [today]);

  // The chosen screen's seat types decide which prices to ask for.
  useEffect(() => {
    if (!screenId) return;
    let live = true;
    api<{ layout: SeatLayout }>(`/partner/screens/${screenId}`)
      .then(({ layout }) => {
        if (!live) return;
        setSeatTypes(layout.seatTypes);
        setPrices((p) => Object.fromEntries(layout.seatTypes.map((t) => [t.key, p[t.key] ?? String(DEFAULT_PRICE[t.key] ?? 200)])));
      })
      .catch((e) => live && setMessage(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [screenId]);

  const pickMovie = (id: string) => {
    setMovieId(id);
    const m = movies.find((x) => x.id === id);
    setLanguage(m?.languages[0] ?? "");
  };
  const toggleDate = (d: string) => setDates((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d].sort()));
  const addTime = (t: string) => {
    if (!/^\d{2}:\d{2}$/.test(t)) return;
    setTimes((ts) => (ts.includes(t) ? ts : [...ts, t].sort()));
    setNewTime("");
  };
  /** A full day from 9 am: each show starts after the last one ends plus the gap, on a quarter hour. */
  const suggestDay = () => {
    if (!movie) return;
    const out: string[] = [];
    for (let t = 9 * 60; t + movie.durationMin <= 24 * 60 + 30 && out.length < 8; ) {
      out.push(fromMin(t));
      t = Math.ceil((t + movie.durationMin + SHOW_GAP_MIN) / 15) * 15;
    }
    setTimes(out);
  };

  // Times closer together than the movie's length + gap can't all run on one screen.
  const tooClose = useMemo(() => {
    if (!movie) return [];
    const out: [string, string][] = [];
    for (let i = 1; i < times.length; i++)
      if (toMin(times[i]!) - toMin(times[i - 1]!) < movie.durationMin + SHOW_GAP_MIN) out.push([times[i - 1]!, times[i]!]);
    return out;
  }, [times, movie]);

  const pricePaise = useMemo(
    () => Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, Math.round(Number(v) * 100)])),
    [prices],
  );
  const capacity = theatre.screens.find((x) => x.id === screenId)?.capacity;
  const count = dates.length * times.length;
  const ready = movie && language && screenId && seatTypes && dates.length && times.length && count <= MAX_SHOWS_PER_REQUEST;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setErrors({});
    setMessage(null);
    setDemandErr(null);
    try {
      const body = {
        movieId,
        screenId,
        language,
        format,
        dates,
        times,
        prices: pricePaise,
        demandPricing: demandRule(demand),
      };
      setResult(await api<ScheduleResult>(`/partner/theatres/${theatre.id}/shows`, { method: "POST", body }));
    } catch (e) {
      const f = fieldErrors(e);
      setErrors(f);
      setDemandErr(demandError(e));
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (result)
    return (
      <div className="flex flex-col gap-5">
        <h1 className="font-display text-3xl font-semibold text-white">
          {result.created ? `${result.created} ${result.created === 1 ? "show" : "shows"} scheduled` : "No shows were added"}
        </h1>
        {result.created > 0 && (
          <p className="text-fg2">
            {theatre.status === "active"
              ? "They’re on sale now on Book It."
              : "They’ll go on sale as soon as Book It approves your theatre."}
          </p>
        )}
        {result.skipped.length > 0 && (
          <div className="flex flex-col gap-2 rounded-2xl border border-warn/40 bg-panel p-4">
            <p className="font-semibold text-warn-fg">
              {result.skipped.length} {result.skipped.length === 1 ? "show was" : "shows were"} skipped:
            </p>
            <ul className="flex flex-col gap-1 text-sm text-fg2">
              {result.skipped.map((s) => (
                <li key={s.startsAt}>
                  {formatDay(s.startsAt)}, {formatTime(s.startsAt)}: {SKIP_TEXT[s.reason]}
                  {s.clash && ` ${s.clash.title} at ${formatTime(s.clash.startsAt)}`}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <Link href={back} className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft">
            View schedule
          </Link>
          <button
            type="button"
            onClick={() => setResult(null)}
            className="min-h-12 rounded-xl border border-edge px-6 font-semibold text-fg hover:border-accent"
          >
            Schedule more
          </button>
        </div>
      </div>
    );

  const err = (k: string) => errors[k] && <span className="text-sm text-red-300">{errors[k]}</span>;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href={back} className="text-sm font-semibold text-accent-soft hover:text-white">
          ← Shows at {theatre.name}
        </Link>
        <h1 className="font-display text-3xl font-semibold text-white">Schedule shows</h1>
        <p className="text-fg2">Pick a movie and screen, then the dates and show times. Every date gets every time.</p>
      </div>

      <Step n={1} title="Movie">
        <select className={field} value={movieId} onChange={(e) => pickMovie(e.target.value)} aria-invalid={!!errors.movieId} aria-label="Movie">
          <option value="">Choose a movie</option>
          {(["now_showing", "coming_soon"] as const).map((st) => (
            <optgroup key={st} label={st === "now_showing" ? "Now showing" : "Coming soon"}>
              {movies
                .filter((m) => m.status === st)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        {err("movieId")}
        {movie && (
          <>
            <p className="text-sm text-muted">
              {formatDuration(movie.durationMin)}
              {movie.certificate ? ` · ${movie.certificate}` : ""}
              {movie.releaseDate ? ` · releases ${formatDay(`${movie.releaseDate}T12:00:00Z`)}` : ""}
            </p>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-fg2">Language</span>
              <div className="flex flex-wrap gap-2">
                {movie.languages.map((l) => (
                  <button key={l} type="button" aria-pressed={language === l} onClick={() => setLanguage(l)} className={chip}>
                    {l}
                  </button>
                ))}
              </div>
              {err("language")}
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-fg2">Format</span>
              <div className="flex flex-wrap gap-2">
                {SHOW_FORMATS.map((f) => (
                  <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} className={chip}>
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </Step>

      <Step n={2} title="Screen and ticket prices">
        <div className="flex flex-wrap gap-2">
          {theatre.screens.map((s) => (
            <button key={s.id} type="button" aria-pressed={screenId === s.id} onClick={() => setScreenId(s.id)} className={chip}>
              {s.name} · {s.capacity} seats
            </button>
          ))}
        </div>
        {err("screenId")}
        {screenId && seatTypes && (
          <div className="grid gap-3 sm:grid-cols-2">
            {seatTypes.map((t) => (
              <label key={t.key} className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-fg2">{t.label} seat (₹)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={10}
                  max={5000}
                  value={prices[t.key] ?? ""}
                  onChange={(e) => setPrices((p) => ({ ...p, [t.key]: e.target.value }))}
                  aria-invalid={!!errors.prices}
                  className={field}
                />
              </label>
            ))}
            <span className="text-xs text-muted sm:col-span-2">
              Ticket price per seat, including GST. The customer also pays the Book It convenience fee on top.
            </span>
          </div>
        )}
        {err("prices")}
        {screenId && seatTypes && (
          <DemandPricingFields
            value={demand}
            onChange={(v) => setDemand(v.on && !demand.on && !v.max ? { ...v, max: demandForm(null, Object.values(pricePaise)).max } : v)}
            prices={pricePaise}
            capacity={capacity}
            error={demandErr}
          />
        )}
      </Step>

      <Step n={3} title="Dates">
        <div className="flex flex-wrap gap-2">
          {chipDates.map((d) => {
            const p = dateParts(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={dates.includes(d)}
                onClick={() => toggleDate(d)}
                className={`${chip} flex flex-col items-center px-3 py-1 leading-tight`}
              >
                <span className="text-[11px]">{p.dow}</span>
                <span>
                  {p.day} {p.month}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button type="button" onClick={() => setDates(chipDates.slice(0, 7))} className="min-h-11 font-semibold text-accent-soft hover:text-white">
            Next 7 days
          </button>
          <button type="button" onClick={() => setDates([])} className="min-h-11 font-semibold text-muted hover:text-white">
            Clear
          </button>
          <label className="flex items-center gap-2">
            <span className="text-muted">Another date:</span>
            <input
              type="date"
              min={today}
              max={addDays(today, SCHEDULE_DAYS_AHEAD)}
              value={extraDate}
              onChange={(e) => {
                setExtraDate("");
                if (e.target.value && !dates.includes(e.target.value)) setDates((ds) => [...ds, e.target.value].sort());
              }}
              className="h-11 rounded-xl border border-edge bg-field px-3 text-fg [color-scheme:dark]"
            />
          </label>
        </div>
        {dates.some((d) => !chipDates.includes(d)) && (
          <p className="text-sm text-fg2">
            Also:{" "}
            {dates
              .filter((d) => !chipDates.includes(d))
              .map((d) => {
                const p = dateParts(d);
                return (
                  <button key={d} type="button" onClick={() => toggleDate(d)} className="mr-2 underline decoration-dotted" aria-label={`Remove ${p.day} ${p.month}`}>
                    {p.dow} {p.day} {p.month} ×
                  </button>
                );
              })}
          </p>
        )}
        {err("dates")}
      </Step>

      <Step n={4} title="Show times">
        <div className="flex flex-wrap gap-2">
          {times.map((t) => (
            <span key={t} className="flex min-h-11 items-center gap-2 rounded-full border border-accent bg-raised pr-1 pl-4 text-sm text-white">
              {time12(t)}
              {movie && <span className="text-xs text-muted">ends {time12(fromMin(toMin(t) + movie.durationMin))}</span>}
              <button
                type="button"
                onClick={() => setTimes((ts) => ts.filter((x) => x !== t))}
                aria-label={`Remove ${time12(t)}`}
                className="flex size-9 items-center justify-center rounded-full text-muted hover:bg-edge hover:text-white"
              >
                ×
              </button>
            </span>
          ))}
          {times.length === 0 && <span className="text-sm text-muted">No times yet.</span>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="time"
            value={newTime}
            onChange={(e) => setNewTime(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addTime(newTime)}
            aria-label="Show time"
            className="h-11 rounded-xl border border-edge bg-field px-3 text-fg [color-scheme:dark]"
          />
          <button
            type="button"
            onClick={() => addTime(newTime)}
            disabled={!newTime}
            className="min-h-11 rounded-xl border border-edge px-4 text-sm font-semibold text-fg hover:border-accent disabled:opacity-50"
          >
            Add time
          </button>
          {movie && (
            <button type="button" onClick={suggestDay} className="min-h-11 text-sm font-semibold text-accent-soft hover:text-white">
              Suggest a full day
            </button>
          )}
        </div>
        {tooClose.map(([a, b]) => (
          <p key={b} className="text-sm text-warn-fg">
            {time12(b)} starts too soon after {time12(a)}: {movie!.title} runs {formatDuration(movie!.durationMin)}, plus {SHOW_GAP_MIN} minutes
            between shows. Only one of them will be added.
          </p>
        ))}
        {err("times")}
      </Step>

      <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-line bg-ink/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-white">
            {count ? `${count} ${count === 1 ? "show" : "shows"}` : "No shows yet"}
            {count > MAX_SHOWS_PER_REQUEST && ` · at most ${MAX_SHOWS_PER_REQUEST} at a time`}
          </span>
          <span className="text-sm text-muted">
            {dates.length} {dates.length === 1 ? "date" : "dates"} × {times.length} {times.length === 1 ? "time" : "times"}
          </span>
          {message && (
            <span role="alert" className="text-sm text-red-300">
              {message}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={submit}
          disabled={!ready || busy}
          className="flex min-h-12 items-center justify-center rounded-xl bg-accent px-8 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
        >
          {busy ? "Scheduling…" : "Schedule shows"}
        </button>
      </div>
    </>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-edge bg-panel p-4 sm:p-5" aria-label={title}>
      <h2 className="flex items-center gap-3 font-semibold text-white">
        <span className="flex size-7 items-center justify-center rounded-full bg-raised text-sm text-accent-soft">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
