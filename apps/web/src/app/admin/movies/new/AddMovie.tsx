"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminMovie, MovieDraft, MovieInput, WikidataHit } from "@bookit/shared";
import { api, errorMessage } from "@/lib/partner-api";
import { AdminOnly } from "../../AdminOnly";
import { MovieForm } from "../MovieForm";

const BLANK: MovieInput = {
  title: "",
  status: "coming_soon",
  releaseDate: null,
  durationMin: 0,
  languages: [],
  genres: [],
  certificate: null,
  synopsis: null,
  synopsisSource: null,
  cast: [],
  trailerUrl: null,
  wikidataId: null,
};

export function AddMovie() {
  return <AdminOnly>{() => <Add />}</AdminOnly>;
}

/** Step 1: find the film on Wikidata (or skip). Step 2: check the filled-in form and save. */
function Add() {
  const router = useRouter();
  const [draft, setDraft] = useState<{ key: string; movie: MovieInput } | null>(null);

  async function save(values: MovieInput) {
    const m = await api<AdminMovie>("/admin/movies", { method: "POST", body: values });
    router.push(`/admin/movies/edit?id=${m.id}&added=1`);
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/movies" className="text-sm font-semibold text-accent-soft hover:text-white">
          ← All movies
        </Link>
        <h1 className="font-display text-3xl font-semibold text-white">Add a movie</h1>
      </div>

      {draft ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-fg2">
              {draft.movie.wikidataId
                ? "Filled in from Wikidata. Check everything, add what’s missing (running time, certificate), then save."
                : "Fill in the details, then save."}
            </p>
            <button type="button" onClick={() => setDraft(null)} className="min-h-11 text-sm font-semibold text-accent-soft hover:text-white">
              ← Search again
            </button>
          </div>
          <MovieForm key={draft.key} initial={draft.movie} submitLabel="Add movie" onSubmit={save} />
        </>
      ) : (
        <Search onPick={(key, movie) => setDraft({ key, movie })} />
      )}
    </>
  );
}

function Search({ onPick }: { onPick: (key: string, movie: MovieInput) => void }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [hits, setHits] = useState<WikidataHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBusy("search");
    setError(null);
    try {
      setHits((await api<{ results: WikidataHit[] }>(`/admin/wikidata/search?q=${encodeURIComponent(q.trim())}`)).results);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function pick(hit: WikidataHit) {
    setBusy(hit.wikidataId);
    setError(null);
    try {
      const draft = await api<MovieDraft>(`/admin/wikidata/${hit.wikidataId}`);
      onPick(hit.wikidataId, { ...draft, movieId: undefined } as MovieInput);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <form onSubmit={search} className="flex flex-col gap-3 rounded-2xl border border-edge bg-panel p-5">
        <label htmlFor="wd-q" className="font-semibold text-white">
          Movie name
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="wd-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. Kalki 2898 AD"
            className="h-12 w-full min-w-0 rounded-xl border border-edge bg-field px-4 text-fg sm:flex-1"
          />
          <button
            type="submit"
            disabled={busy !== null || q.trim().length < 2}
            className="min-h-12 rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
          >
            {busy === "search" ? "Searching…" : "Search"}
          </button>
        </div>
        <p className="text-sm text-muted">
          We look it up on Wikidata, a free movie database, and fill in the details for you. Very new films may not be there yet.
        </p>
      </form>

      {error && (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">
          {error}
        </p>
      )}

      {hits && (
        <ul className="flex flex-col gap-2" aria-label="Search results">
          {hits.length === 0 && <li className="rounded-2xl border border-dashed border-edge p-5 text-fg2">No films found with that name.</li>}
          {hits.map((h) => (
            <li key={h.wikidataId} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-edge bg-panel p-4">
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold text-white">{h.title}</span>
                {h.description && <span className="text-sm text-fg2">{h.description}</span>}
              </span>
              {h.movieId ? (
                <Link href={`/admin/movies/edit?id=${h.movieId}`} className="min-h-11 content-center text-sm font-semibold text-accent-soft hover:text-white">
                  Already added: edit →
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => pick(h)}
                  disabled={busy !== null}
                  className="min-h-11 rounded-xl border border-accent px-5 text-sm font-semibold text-white hover:bg-accent hover:text-on-accent disabled:opacity-60"
                >
                  {busy === h.wikidataId ? "Loading…" : "Choose"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-edge p-5">
        <p className="text-fg2">Can’t find it? Type the details yourself.</p>
        <button
          type="button"
          onClick={() => onPick("blank", { ...BLANK, title: q.trim() })}
          className="min-h-11 rounded-xl border border-edge px-5 text-sm font-semibold text-fg hover:border-accent"
        >
          Enter details yourself
        </button>
      </div>
    </section>
  );
}
