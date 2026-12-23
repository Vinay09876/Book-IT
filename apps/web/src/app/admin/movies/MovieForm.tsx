"use client";

import { useState } from "react";
import { CERTIFICATES, COMMON_LANGUAGES, type MovieInput, type MovieStatus } from "@bookit/shared";
import { ApiError, errorMessage, fieldErrors } from "@/lib/partner-api";

const STATUS: Record<MovieStatus, { label: string; help: string; cls: string }> = {
  now_showing: { label: "Now showing", help: "Released. Theatres can schedule shows.", cls: "border-emerald-400/40 text-emerald-300" },
  coming_soon: {
    label: "Coming soon",
    help: "Listed under Coming soon. Theatres can already schedule shows (advance booking).",
    cls: "border-accent/50 text-accent-soft",
  },
  draft: { label: "Hidden", help: "Not shown to customers or theatres. Use it while you fill in the details.", cls: "border-edge text-fg2" },
  archived: { label: "Archived", help: "Run finished. Hidden from customers; theatres can’t add new shows.", cls: "border-edge text-muted" },
};
const STATUS_ORDER: MovieStatus[] = ["now_showing", "coming_soon", "draft", "archived"];

export function MovieStatusBadge({ status }: { status: MovieStatus }) {
  const s = STATUS[status];
  return <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>;
}

const list = (t: string) =>
  t
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

/** The movie details form, used to add a movie (filled in from Wikidata) and to edit one. */
export function MovieForm({
  initial,
  posterUrl,
  submitLabel,
  onSubmit,
}: {
  initial: MovieInput;
  /** Set when editing: whether the movie has a poster yet. */
  posterUrl?: string | null;
  submitLabel: string;
  onSubmit: (values: MovieInput) => Promise<void>;
}) {
  const director = initial.cast.find((c) => c.role === "Director")?.name ?? "";
  const [v, setV] = useState({
    title: initial.title,
    status: initial.status,
    releaseDate: initial.releaseDate ?? "",
    duration: initial.durationMin ? String(initial.durationMin) : "",
    certificate: initial.certificate ?? "",
    languages: initial.languages,
    genres: initial.genres.join(", "),
    director,
    cast: initial.cast
      .filter((c) => c.role !== "Director")
      .map((c) => c.name)
      .join(", "),
    synopsis: initial.synopsis ?? "",
    synopsisSource: initial.synopsisSource,
    trailerUrl: initial.trailerUrl ?? "",
  });
  const [newLang, setNewLang] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((x) => ({ ...x, [k]: value }));

  const langChoices = [...new Set([...COMMON_LANGUAGES, ...v.languages])];
  const toggleLang = (l: string) => set("languages", v.languages.includes(l) ? v.languages.filter((x) => x !== l) : [...v.languages, l]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      await onSubmit({
        title: v.title.trim(),
        status: v.status,
        releaseDate: v.releaseDate || null,
        durationMin: Number(v.duration) || 0,
        certificate: (v.certificate || null) as MovieInput["certificate"],
        languages: v.languages,
        genres: list(v.genres),
        cast: [...(v.director.trim() ? [{ name: v.director.trim(), role: "Director" }] : []), ...list(v.cast).map((name) => ({ name }))],
        synopsis: v.synopsis.trim() || null,
        synopsisSource: v.synopsis.trim() ? v.synopsisSource : null,
        trailerUrl: v.trailerUrl.trim() || null,
        wikidataId: initial.wikidataId,
      });
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(f);
      setError(err instanceof ApiError && err.code === "invalid_body" ? "Please fix the highlighted fields." : errorMessage(err));
      setBusy(false);
      // Show the first problem.
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
    }
  }

  const field = "h-12 w-full rounded-xl border border-edge bg-field px-4 text-fg aria-[invalid=true]:border-red-400";
  const chip =
    "min-h-11 rounded-full border border-edge px-4 text-sm text-fg2 hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-on-accent";

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6 rounded-2xl border border-edge bg-panel p-5 sm:p-6">
      <Field label="Title" error={errors.title} htmlFor="m-title">
        <input id="m-title" value={v.title} onChange={(e) => set("title", e.target.value)} aria-invalid={!!errors.title} className={field} />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold text-white">Status</legend>
        <div className="flex flex-wrap gap-2">
          {STATUS_ORDER.map((s) => (
            <button key={s} type="button" aria-pressed={v.status === s} onClick={() => set("status", s)} className={chip}>
              {STATUS[s].label}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">{STATUS[v.status].help}</p>
      </fieldset>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Release date" error={errors.releaseDate} htmlFor="m-date">
          <input
            id="m-date"
            type="date"
            value={v.releaseDate}
            onChange={(e) => set("releaseDate", e.target.value)}
            aria-invalid={!!errors.releaseDate}
            className={field}
          />
        </Field>
        <Field label="Running time (minutes)" error={errors.durationMin} htmlFor="m-dur" hint="Used to set when each show ends.">
          <input
            id="m-dur"
            type="number"
            inputMode="numeric"
            min={30}
            max={300}
            placeholder="e.g. 152"
            value={v.duration}
            onChange={(e) => set("duration", e.target.value)}
            aria-invalid={!!errors.durationMin}
            className={field}
          />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold text-white">Certificate (CBFC)</legend>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={!v.certificate} onClick={() => set("certificate", "")} className={chip}>
            Not known yet
          </button>
          {CERTIFICATES.map((c) => (
            <button key={c} type="button" aria-pressed={v.certificate === c} onClick={() => set("certificate", c)} className={chip}>
              {c}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold text-white">Languages it’s released in</legend>
        <div className="flex flex-wrap gap-2">
          {langChoices.map((l) => (
            <button key={l} type="button" aria-pressed={v.languages.includes(l)} onClick={() => toggleLang(l)} className={chip}>
              {l}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            value={newLang}
            onChange={(e) => setNewLang(e.target.value)}
            placeholder="Another language"
            aria-label="Another language"
            className="h-11 min-w-0 flex-1 rounded-xl border border-edge bg-field px-4 text-fg sm:max-w-60"
          />
          <button
            type="button"
            disabled={!newLang.trim()}
            onClick={() => {
              const l = newLang.trim().replace(/^./, (ch) => ch.toUpperCase());
              if (!v.languages.includes(l)) set("languages", [...v.languages, l]);
              setNewLang("");
            }}
            className="min-h-11 rounded-xl border border-edge px-4 text-sm font-semibold text-fg hover:border-accent disabled:opacity-50"
          >
            Add
          </button>
        </div>
        {errors.languages && <p className="text-sm text-red-300">{errors.languages}</p>}
        <p className="text-sm text-muted">
          Theatres can only schedule shows in these languages. Wikidata usually lists only the original language: tick the dubbed
          versions too.
        </p>
      </fieldset>

      <Field label="Genres" error={errors.genres} htmlFor="m-genres" hint="Separate with commas, e.g. Action, Drama">
        <input id="m-genres" value={v.genres} onChange={(e) => set("genres", e.target.value)} aria-invalid={!!errors.genres} className={field} />
      </Field>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Director" htmlFor="m-dir">
          <input id="m-dir" value={v.director} onChange={(e) => set("director", e.target.value)} className={field} />
        </Field>
        <Field label="Cast" error={errors.cast} htmlFor="m-cast" hint="Main actors, separated with commas">
          <input id="m-cast" value={v.cast} onChange={(e) => set("cast", e.target.value)} aria-invalid={!!errors.cast} className={field} />
        </Field>
      </div>

      <Field label="Description" error={errors.synopsis} htmlFor="m-syn">
        <textarea
          id="m-syn"
          rows={6}
          value={v.synopsis}
          onChange={(e) => set("synopsis", e.target.value)}
          aria-invalid={!!errors.synopsis}
          placeholder="Leave empty if you don't have one yet. Never copy text from other ticket sites."
          className="w-full rounded-xl border border-edge bg-field px-4 py-3 text-fg aria-[invalid=true]:border-red-400"
        />
        {v.synopsisSource && v.synopsis.trim() && (
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
            From Wikipedia. The movie page credits it with a link, as Wikipedia’s licence requires.
            <button type="button" onClick={() => set("synopsisSource", null)} className="min-h-11 font-semibold text-accent-soft hover:text-white">
              I rewrote it myself: remove the credit
            </button>
          </p>
        )}
      </Field>

      <Field label="Trailer (YouTube link)" error={errors.trailerUrl} htmlFor="m-trailer">
        <input
          id="m-trailer"
          type="url"
          inputMode="url"
          placeholder="https://www.youtube.com/watch?v=…"
          value={v.trailerUrl}
          onChange={(e) => set("trailerUrl", e.target.value)}
          aria-invalid={!!errors.trailerUrl}
          className={field}
        />
      </Field>

      {posterUrl !== undefined && (
        <p className="rounded-xl border border-edge p-4 text-sm text-fg2">
          <b className="text-fg">Poster:</b> {posterUrl ? "added." : "not added yet. Until then the site shows a designed cover with the title."}{" "}
          Poster upload will come here once image storage is set up; for now, send official posters to your developer.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5">
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 rounded-xl bg-accent px-8 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
        >
          {busy ? "Saving…" : submitLabel}
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="font-semibold text-white">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-sm text-muted">{hint}</p>}
      {error && <p className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
