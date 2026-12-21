"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MovieCard } from "@/lib/api";
import { Poster } from "./Poster";

type Item = MovieCard & { comingSoon: boolean };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

/** Best matches first: title starts with the query, then title contains it, then language/genre. */
function search(items: Item[], query: string): Item[] {
  const q = norm(query);
  if (!q) return items;
  const scored: [number, Item][] = [];
  for (const m of items) {
    const title = norm(m.title);
    let score = 0;
    if (title.startsWith(q)) score = 4;
    else if (title.split(" ").some((w) => w.startsWith(q))) score = 3;
    else if (title.includes(q)) score = 2;
    else if ([...m.languages, ...m.genres].some((x) => norm(x).startsWith(q))) score = 1;
    if (score) scored.push([score + (m.comingSoon ? 0 : 0.5), m]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map(([, m]) => m);
}

/** Search button in the header; opens a search panel over the page. */
export function MovieSearch({
  city,
  movies,
  shortcut = false,
}: {
  city: { name: string; slug: string };
  movies: { nowShowing: MovieCard[]; comingSoon: MovieCard[] };
  /** Listen for the "/" key (only one search on the page should). */
  shortcut?: boolean;
}) {
  const { slug: citySlug, name: cityName } = city;
  const { nowShowing, comingSoon } = movies;
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");

  const items = useMemo<Item[]>(() => {
    const showing = new Set(nowShowing.map((m) => m.id));
    return [
      ...nowShowing.map((m) => ({ ...m, comingSoon: false })),
      ...comingSoon.filter((m) => !showing.has(m.id)).map((m) => ({ ...m, comingSoon: true })),
    ];
  }, [nowShowing, comingSoon]);
  const results = useMemo(() => search(items, query), [items, query]);

  function open() {
    dialog.current?.showModal();
    requestAnimationFrame(() => input.current?.focus());
  }
  function close() {
    dialog.current?.close();
  }

  // "/" opens search from anywhere (like many sites), unless you're typing in a field.
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !dialog.current?.open && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  const href = (m: Item) => `/${citySlug}/movies/${m.slug}`;

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Search movies"
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-edge bg-raised text-fg hover:border-accent md:w-56 md:justify-start md:gap-2 md:px-4"
      >
        <SearchIcon />
        <span className="hidden text-sm text-muted md:inline">Search movies</span>
      </button>

      <dialog
        ref={dialog}
        onClose={() => setQuery("")}
        onClick={(e) => e.target === dialog.current && close()}
        aria-label="Search movies"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-ink p-0 text-fg backdrop:bg-black/70 sm:mx-auto sm:mt-20 sm:h-auto sm:max-h-[70vh] sm:max-w-xl sm:rounded-2xl sm:border sm:border-edge sm:bg-panel"
      >
        <div className="flex h-full flex-col">
          <form
            className="flex items-center gap-2 border-b border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (results[0]) {
                close();
                router.push(href(results[0]));
              }
            }}
          >
            <label className="flex min-h-12 flex-1 items-center gap-2 rounded-xl border border-edge bg-field px-3 focus-within:border-accent">
              <SearchIcon />
              <span className="sr-only">Search movies in {cityName}</span>
              <input
                ref={input}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search movies in ${cityName}`}
                autoComplete="off"
                enterKeyHint="search"
                className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-muted"
              />
            </label>
            <button type="button" onClick={close} className="min-h-12 px-3 font-medium text-accent-soft hover:text-white">
              Cancel
            </button>
          </form>

          <div className="flex-1 overflow-y-auto p-2" aria-live="polite">
            {!query.trim() && <p className="px-2 py-2 text-xs font-semibold tracking-wide text-muted uppercase">All movies in {cityName}</p>}
            {results.length === 0 ? (
              <p className="px-3 py-8 text-center text-fg2">
                No movies match “{query.trim()}” in {cityName}. Try a title, a language like Telugu, or a genre like Action.
              </p>
            ) : (
              <ul className="flex flex-col">
                {results.map((m) => (
                  <li key={m.id}>
                    <Link
                      href={href(m)}
                      onClick={close}
                      className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-raised focus-visible:bg-raised"
                    >
                      <Poster title={m.title} slug={m.slug} posterUrl={m.posterUrl} size="xs" className="w-11 shrink-0 rounded-md" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-semibold text-white">{m.title}</span>
                        <span className="truncate text-xs text-muted">
                          {[m.languages.join(", "), m.genres.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      {m.comingSoon && (
                        <span className="shrink-0 rounded-full border border-edge px-2 py-0.5 text-[11px] text-fg2">Coming soon</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9AA8C4" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
