"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AdminMovieRow, MovieStatus } from "@bookit/shared";
import { Poster } from "@/components/Poster";
import { api, errorMessage } from "@/lib/partner-api";
import { AdminOnly } from "../AdminOnly";
import { MovieStatusBadge } from "./MovieForm";

const FILTERS: { key: MovieStatus | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "now_showing", label: "Now showing" },
  { key: "coming_soon", label: "Coming soon" },
  { key: "draft", label: "Hidden" },
  { key: "archived", label: "Archived" },
];

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function MoviesList() {
  return <AdminOnly>{() => <List />}</AdminOnly>;
}

function List() {
  const [filter, setFilter] = useState<MovieStatus | "all">("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ key: string; list?: AdminMovieRow[]; error?: string } | null>(null);
  const key = `${filter}:${query}`;

  // Search as the admin types, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filter !== "all") params.set("status", filter);
    if (query) params.set("q", query);
    api<{ movies: AdminMovieRow[] }>(`/admin/movies?${params}`)
      .then(({ movies }) => setResult({ key, list: movies }))
      .catch((e) => setResult({ key, error: errorMessage(e) }));
  }, [filter, query, key]);
  const current = result?.key === key ? result : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold text-white">Movies</h1>
        <Link
          href="/admin/movies/new"
          className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
        >
          + Add movie
        </Link>
      </div>

      <div className="flex flex-col gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by title"
          aria-label="Search movies by title"
          className="h-12 rounded-xl border border-edge bg-field px-4 text-fg"
        />
        <div role="tablist" aria-label="Movie status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              type="button"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className="min-h-11 rounded-full border border-edge px-4 text-sm text-fg2 hover:border-accent aria-selected:border-accent aria-selected:bg-accent aria-selected:font-semibold aria-selected:text-on-accent"
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {current?.error && <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{current.error}</p>}
      {!current && <div className="h-64 animate-pulse rounded-2xl bg-panel" aria-busy="true" />}
      {current?.list?.length === 0 && <p className="rounded-2xl border border-dashed border-edge p-6 text-fg2">No movies found.</p>}
      <ul className="flex flex-col gap-2">
        {current?.list?.map((m) => {
          const missing = [!m.certificate && "certificate", !m.hasSynopsis && "description", !m.posterUrl && "poster"].filter(Boolean);
          return (
            <li key={m.id}>
              <Link
                href={`/admin/movies/edit?id=${m.id}`}
                className="flex items-center gap-4 rounded-2xl border border-edge bg-panel p-3 hover:border-accent"
              >
                <Poster title={m.title} slug={m.slug} posterUrl={m.posterUrl} size="xs" className="w-12 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-white">{m.title}</span>
                    <MovieStatusBadge status={m.status} />
                  </span>
                  <span className="truncate text-sm text-fg2">
                    {[m.releaseDate && dateFmt.format(new Date(m.releaseDate)), m.languages.join(", "), `${m.durationMin} min`, m.certificate]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="text-xs text-muted">
                    {m.upcomingShows ? `${m.upcomingShows} upcoming show${m.upcomingShows > 1 ? "s" : ""}` : "No upcoming shows"}
                    {missing.length > 0 && <span className="text-warn-fg"> · Missing {missing.join(", ")}</span>}
                  </span>
                </span>
                <span className="text-sm font-semibold text-accent-soft">Edit →</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
