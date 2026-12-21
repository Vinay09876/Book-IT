"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { MovieCard } from "@/lib/api";
import { Poster } from "./Poster";

/** Movie grid with language filter chips (filters instantly, no reload). */
export function MovieBrowser({
  movies,
  citySlug,
  captions,
  localLanguage,
}: {
  movies: MovieCard[];
  citySlug: string;
  /** Text under each title by movie id; defaults to "Language · Genre". */
  captions?: Record<string, string>;
  /** The city's own language: its chip comes first, right after "All". */
  localLanguage?: string;
}) {
  const languages = useMemo(() => {
    const count = new Map<string, number>();
    for (const m of movies)
      for (const l of m.languages) count.set(l, (count.get(l) ?? 0) + 1);
    return [...count.entries()]
      .sort(
        (a, b) =>
          Number(b[0] === localLanguage) - Number(a[0] === localLanguage) ||
          b[1] - a[1],
      )
      .map(([l]) => l);
  }, [movies, localLanguage]);
  const [lang, setLang] = useState<string | null>(null);
  const shown = lang
    ? movies.filter((m) => m.languages.includes(lang))
    : movies;

  return (
    <div className="flex flex-col gap-5">
      {languages.length > 1 && (
        <div className="relative -mx-4 sm:mx-0">
          <div
            role="group"
            aria-label="Filter by language"
            className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-1 sm:px-0"
          >
            {[null, ...languages].map((l) => {
              const on = lang === l;
              return (
                <button
                  key={l ?? "all"}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setLang(l)}
                  className={`min-h-9 shrink-0 rounded-full border px-4 text-sm whitespace-nowrap transition-colors ${
                    on
                      ? "border-accent bg-accent font-semibold text-on-accent"
                      : "border-edge font-medium text-fg2 hover:border-accent"
                  }`}
                >
                  {l ?? "All"}
                </button>
              );
            })}
          </div>
          {/* Fade on the right: hints that the row scrolls sideways on small screens. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-ink sm:hidden"
          />
        </div>
      )}

      <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {shown.map((m) => (
          <li key={m.id}>
            <Link
              href={`/${citySlug}/movies/${m.slug}`}
              className="group flex flex-col gap-2.5"
            >
              <Poster
                title={m.title}
                slug={m.slug}
                posterUrl={m.posterUrl}
                certificate={m.certificate}
                subtitle={m.genres[0]}
                className="transition duration-200 group-hover:-translate-y-1 group-hover:ring-accent/60"
              />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm leading-snug font-semibold text-white group-hover:text-accent-soft">
                  {m.title}
                </span>
                <span className="text-xs text-muted">
                  {captions?.[m.id] ??
                    [m.languages.join(", "), m.genres[0]]
                      .filter(Boolean)
                      .join(" · ")}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MovieGridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-2.5">
          <div className="aspect-[2/3] animate-pulse rounded-xl bg-panel" />
          <div className="h-4 w-3/4 animate-pulse rounded bg-panel" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-panel" />
        </div>
      ))}
    </div>
  );
}
