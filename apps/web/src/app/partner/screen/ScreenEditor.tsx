"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MAX_SCREEN_SEATS, SEAT_TYPE_OPTIONS, type SeatLayout } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { api, errorMessage, fieldErrors } from "@/lib/partner-api";
import { fromLayout, gridLabels, MAX_COLS, MAX_ROWS, PRESETS, seatCounts, toLayout, type Grid } from "./grid";

interface ScreenData {
  id: string;
  theatreId: string;
  name: string;
  layout: SeatLayout;
  capacity: number;
  upcomingShows: number;
}

/** Colour per seat type, matching the legend. */
const TYPE_STYLE: Record<string, string> = {
  classic: "bg-accent/80 border-accent",
  premium: "bg-warn/80 border-warn",
  recliner: "bg-violet-400/80 border-violet-400",
  sofa: "bg-teal-400/80 border-teal-400",
};
const typeStyle = (t: string) => TYPE_STYLE[t] ?? "bg-fg2/70 border-fg2";
const typeLabel = (t: string) => SEAT_TYPE_OPTIONS.find((o) => o.key === t)?.label ?? t;

export function ScreenEditor() {
  const params = useSearchParams();
  const id = params.get("id");
  const theatreId = params.get("theatre");
  return (
    <RequireSignIn title="Sign in to manage your screens">
      {() => (id ? <EditScreen key={id} id={id} /> : <Editor key={theatreId} theatreId={theatreId ?? ""} />)}
    </RequireSignIn>
  );
}

function EditScreen({ id }: { id: string }) {
  const [screen, setScreen] = useState<ScreenData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ScreenData>(`/partner/screens/${encodeURIComponent(id)}`)
      .then(setScreen)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!screen) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;
  return <Editor theatreId={screen.theatreId} screen={screen} />;
}

function Editor({ theatreId, screen }: { theatreId: string; screen?: ScreenData }) {
  const router = useRouter();
  const [name, setName] = useState(screen?.name ?? "");
  const [grid, setGrid] = useState<Grid>(() => (screen ? fromLayout(screen.layout) : PRESETS[1].make()));
  /** The size picked under "Start from" (a new screen starts as Medium). */
  const [preset, setPreset] = useState<string | null>(screen ? null : PRESETS[1].label);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const locked = (screen?.upcomingShows ?? 0) > 0;
  const back = `/partner/theatre?id=${theatreId}`;

  const labels = useMemo(() => gridLabels(grid), [grid]);
  const counts = useMemo(() => seatCounts(grid), [grid]);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);

  // ----- grid edits -----
  const setRows = (n: number) =>
    setGrid((g) => {
      n = Math.max(1, Math.min(MAX_ROWS, n));
      const rows = g.rows.slice(0, n);
      while (rows.length < n) {
        const last = rows[rows.length - 1];
        rows.push({ type: last?.type ?? "classic", on: last ? [...last.on] : Array(g.cols).fill(true) });
      }
      return { ...g, rows };
    });
  const setCols = (n: number) =>
    setGrid((g) => {
      n = Math.max(1, Math.min(MAX_COLS, n));
      return { cols: n, rows: g.rows.map((r) => ({ ...r, on: Array.from({ length: n }, (_, i) => r.on[i] ?? true) })) };
    });
  const setCell = (row: number, col: number, on: boolean) =>
    setGrid((g) => ({ ...g, rows: g.rows.map((r, i) => (i === row ? { ...r, on: r.on.map((v, c) => (c === col ? on : v)) } : r)) }));
  const toggleColumn = (col: number) =>
    setGrid((g) => {
      const allOn = g.rows.every((r) => r.on[col]);
      return { ...g, rows: g.rows.map((r) => ({ ...r, on: r.on.map((v, c) => (c === col ? !allOn : v)) })) };
    });
  /** Row letter: clear a row that has seats (leaves a walkway); refill an empty one like its neighbour, aisles included. */
  const toggleRow = (row: number) =>
    setGrid((g) => {
      const filled = (r?: (typeof g.rows)[number]) => !!r && r.on.some(Boolean);
      const target = g.rows[row]!;
      const like = filled(g.rows[row - 1]) ? g.rows[row - 1] : filled(g.rows[row + 1]) ? g.rows[row + 1] : undefined;
      const on = filled(target) ? target.on.map(() => false) : like ? [...like.on] : target.on.map(() => true);
      return { ...g, rows: g.rows.map((r, i) => (i === row ? { ...r, on } : r)) };
    });
  const setType = (row: number, type: string) =>
    setGrid((g) => ({ ...g, rows: g.rows.map((r, i) => (i === row ? { ...r, type } : r)) }));

  // Drag to paint seats on/off with a mouse or pen (tap still toggles one seat on touch).
  const paint = useRef<boolean | null>(null);
  useEffect(() => {
    const stop = () => (paint.current = null);
    window.addEventListener("pointerup", stop);
    return () => window.removeEventListener("pointerup", stop);
  }, []);

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const body = { name, layout: toLayout(grid) };
      if (screen) await api(`/partner/screens/${screen.id}`, { method: "PUT", body });
      else await api(`/partner/theatres/${encodeURIComponent(theatreId)}/screens`, { method: "POST", body });
      router.push(back);
    } catch (e) {
      const f = fieldErrors(e);
      setErrors(f);
      setMessage(f.name && Object.keys(f).length === 1 ? null : (f._ ?? f.layout ?? errorMessage(e)));
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href={back} className="text-sm font-semibold text-accent-soft hover:text-white">
          ← Back to theatre
        </Link>
        <h1 className="font-display text-3xl font-semibold text-white">{screen ? `Edit ${screen.name}` : "Add a screen"}</h1>
        <p className="text-fg2">
          Draw the seats as they are in your hall. Row A is nearest the screen. Tap a seat to remove it (to leave a gap or
          walkway), tap a gap to add a seat back. Seats are numbered left to right automatically.
        </p>
      </div>

      <label className="flex max-w-sm flex-col gap-1.5">
        <span className="text-sm font-medium text-fg2">Screen name</span>
        <input
          className="min-h-12 rounded-xl border border-edge bg-field px-4 text-fg placeholder:text-muted focus:border-accent aria-[invalid=true]:border-red-400"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Screen 1 or Audi 2"
          maxLength={40}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "name-error" : undefined}
        />
        {errors.name && (
          <span id="name-error" className="text-sm text-red-300">
            {errors.name}
          </span>
        )}
      </label>

      {locked ? (
        <p className="rounded-2xl border border-warn/40 bg-panel p-4 text-warn-fg">
          This screen has {screen!.upcomingShows} upcoming {screen!.upcomingShows === 1 ? "show" : "shows"}, so its seats are
          locked: tickets already sold refer to these seat numbers. You can still rename it.
        </p>
      ) : (
        <div className="flex flex-col gap-4 rounded-2xl border border-edge bg-panel p-4 sm:p-5">
          {!screen && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-fg2">Start from a ready-made layout, then change it below</span>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={preset === p.label}
                    onClick={() => {
                      setGrid(p.make());
                      setPreset(p.label);
                    }}
                    className="min-h-11 rounded-full border border-edge bg-raised px-4 text-sm text-fg hover:border-accent aria-[pressed=true]:border-accent aria-[pressed=true]:bg-accent aria-[pressed=true]:font-semibold aria-[pressed=true]:text-on-accent"
                  >
                    {preset === p.label && "✓ "}
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            <Stepper label="Rows" value={grid.rows.length} min={1} max={MAX_ROWS} onChange={setRows} />
            <Stepper label="Seats per row (including gaps)" value={grid.cols} min={1} max={MAX_COLS} onChange={setCols} />
          </div>
          <p className="text-sm text-muted">
            Tip: tap a column number to make that whole column a walkway, or a row letter to clear the row. With a mouse, drag
            across seats to change many at once.
          </p>
        </div>
      )}

      <section aria-label="Seat layout" className="flex flex-col rounded-2xl border border-line bg-panel/40">
        <div className="overflow-x-auto px-3 pt-6 pb-6">
          <div className="mx-auto flex w-max flex-col items-center gap-1.5 select-none">
            <svg viewBox="0 0 320 36" className="mb-3 w-72 sm:w-96" aria-hidden="true">
              <path d="M10 30 Q160 0 310 30" fill="none" stroke="#5B8CFF" strokeWidth="4" strokeLinecap="round" />
              <text x="160" y="34" textAnchor="middle" fill="#9AA8C4" fontSize="9" letterSpacing="3">
                SCREEN
              </text>
            </svg>

            {!locked && (
              <div className="flex items-center gap-1">
                <span className="w-7" />
                {Array.from({ length: grid.cols }, (_, c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleColumn(c)}
                    aria-label={`Column ${c + 1}: turn the whole column on or off`}
                    className="size-7 rounded text-[10px] text-muted hover:bg-raised hover:text-white"
                  >
                    {c + 1}
                  </button>
                ))}
                <span className="w-28" />
              </div>
            )}

            {grid.rows.map((r, ri) => (
              <div key={ri} className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => toggleRow(ri)}
                  aria-label={labels[ri] ? `Row ${labels[ri]}: clear the row` : "Empty row (walkway): add seats back"}
                  className="size-7 rounded text-xs font-semibold text-muted enabled:hover:bg-raised enabled:hover:text-white"
                >
                  {labels[ri] ?? "·"}
                </button>
                {r.on.slice(0, grid.cols).map((on, ci) => (
                  <button
                    key={ci}
                    type="button"
                    disabled={locked}
                    aria-pressed={on}
                    aria-label={`Row ${labels[ri] ?? ri + 1}, position ${ci + 1}: ${on ? "seat" : "gap"}`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      paint.current = !on;
                      setCell(ri, ci, !on);
                    }}
                    onPointerEnter={(e) => {
                      if (paint.current !== null && e.buttons === 1 && on !== paint.current) setCell(ri, ci, paint.current);
                    }}
                    onClick={(e) => {
                      if (e.detail === 0) setCell(ri, ci, !on); // keyboard
                    }}
                    className={`size-7 rounded-t-md border ${on ? typeStyle(r.type) : "border-dashed border-edge/60 bg-transparent"} enabled:hover:brightness-125`}
                  />
                ))}
                <select
                  value={r.type}
                  disabled={locked}
                  onChange={(e) => setType(ri, e.target.value)}
                  aria-label={`Seat type for row ${labels[ri] ?? ri + 1}`}
                  className="ml-2 h-7 w-26 rounded-md border border-edge bg-field px-1.5 text-xs text-fg disabled:opacity-60"
                >
                  {SEAT_TYPE_OPTIONS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                  {!SEAT_TYPE_OPTIONS.some((t) => t.key === r.type) && <option value={r.type}>{r.type}</option>}
                </select>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t border-line bg-ink/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <span className={`font-semibold ${total > MAX_SCREEN_SEATS ? "text-red-300" : "text-white"}`}>
            {total} {total === 1 ? "seat" : "seats"}
            {total > MAX_SCREEN_SEATS && ` · at most ${MAX_SCREEN_SEATS} allowed`}
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg2">
            {[...counts].map(([t, n]) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className={`size-3 rounded-sm border ${typeStyle(t)}`} aria-hidden="true" />
                {typeLabel(t)} {n}
              </span>
            ))}
          </span>
          {message && (
            <span role="alert" className="text-sm text-red-300">
              {message}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={save}
          disabled={busy || total === 0 || total > MAX_SCREEN_SEATS}
          className="flex min-h-12 items-center justify-center rounded-xl bg-accent px-8 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
        >
          {busy ? "Saving…" : screen ? "Save changes" : "Save screen"}
        </button>
      </div>
    </>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const btn = "flex size-11 items-center justify-center rounded-xl border border-edge bg-raised text-lg text-white enabled:hover:border-accent disabled:opacity-40";
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-fg2">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`}>
          −
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(e) => e.target.value && onChange(Number(e.target.value))}
          aria-label={label}
          className="h-11 w-16 rounded-xl border border-edge bg-field text-center text-fg"
        />
        <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>
          +
        </button>
      </div>
    </div>
  );
}
