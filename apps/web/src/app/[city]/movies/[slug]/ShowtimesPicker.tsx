"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { formatPaise } from "@bookit/shared";
import { ScrollRow } from "@/components/ScrollRow";
import type { Showtimes } from "@/lib/api";
import { dateParts, formatTime } from "@/lib/format";
import { API_URL } from "@/lib/session";

type Day = Showtimes["theatres"];

/**
 * Date tabs + theatres for one movie. Switching dates happens in the browser: the tapped date lights
 * up at once, a placeholder shows while that day's shows load (only that small list is fetched, not
 * the whole page), and days already seen come back instantly.
 */
export function ShowtimesPicker({ initial, slug, citySlug }: { initial: Showtimes; slug: string; citySlug: string }) {
  const first = initial.date ?? initial.dates[0]!;
  const [selected, setSelected] = useState(first);
  const [days, setDays] = useState<Record<string, Day>>({ [first]: initial.theatres });
  const [failed, setFailed] = useState(false);
  const loading = useRef(new Map<string, Promise<Day | null>>());

  const load = (d: string) => {
    if (days[d]) return Promise.resolve(days[d]);
    let p = loading.current.get(d);
    if (!p) {
      const q = new URLSearchParams({ city: citySlug, date: d });
      p = fetch(`${API_URL}/movies/${encodeURIComponent(slug)}/showtimes?${q}`)
        .then((r) => (r.ok ? (r.json() as Promise<Showtimes>) : null))
        .then((data) => {
          const theatres = data?.theatres ?? null;
          if (theatres) setDays((x) => ({ ...x, [d]: theatres }));
          return theatres;
        })
        .catch(() => null)
        .finally(() => loading.current.delete(d));
      loading.current.set(d, p);
    }
    return p;
  };

  const pick = (d: string) => {
    setSelected(d);
    setFailed(false);
    // Keep the address shareable (and Back-friendly) without reloading the page.
    window.history.replaceState(window.history.state, "", `/${citySlug}/movies/${slug}?date=${d}#showtimes`);
    void load(d).then((t) => {
      if (!t) setFailed(true);
    });
  };

  const theatres = days[selected];
  return (
    <>
      <ScrollRow as="nav" label="Choose date">
        {initial.dates.map((d) => {
          const p = dateParts(d);
          const on = d === selected;
          return (
            <a
              key={d}
              href={`/${citySlug}/movies/${slug}?date=${d}#showtimes`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return; // let "open in new tab" work
                e.preventDefault();
                pick(d);
              }}
              // Start loading on touch / hover, so the shows are often ready by the time of the tap.
              onPointerEnter={() => void load(d)}
              onTouchStart={() => void load(d)}
              aria-current={on ? "date" : undefined}
              className={`flex min-h-[4.5rem] w-16 shrink-0 flex-col items-center justify-center rounded-xl border transition-colors ${
                on ? "border-accent bg-accent text-on-accent" : "border-edge bg-panel text-fg2 hover:border-accent"
              }`}
            >
              <span className="text-[11px] font-medium uppercase">{p.dow}</span>
              <span className="text-xl leading-tight font-bold">{p.day}</span>
              <span className="text-[10px]">{p.month}</span>
            </a>
          );
        })}
      </ScrollRow>

      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-edge bg-panel p-5 text-fg2">
          Couldn’t load the shows for this date.
          <button type="button" onClick={() => pick(selected)} className="min-h-11 font-semibold text-accent-soft hover:text-white">
            Try again
          </button>
        </div>
      ) : !theatres ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <p role="status" className="text-sm text-fg2">
            Loading shows…
          </p>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-panel" />
          ))}
        </div>
      ) : theatres.length === 0 ? (
        <p className="rounded-xl border border-edge bg-panel p-5 text-fg2">No shows on this date. Pick another date above.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {theatres.map((t) => (
            <li key={t.id} className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-4 sm:p-5 md:flex-row md:items-start md:gap-8">
              <div className="flex items-start gap-3 md:w-72 md:shrink-0">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-raised text-accent-soft" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="5" width="18" height="12" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                  </svg>
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold text-white">{t.name}</span>
                  <span className="text-xs text-muted">{t.address}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.shows.map((s) => (
                  <Link
                    key={s.id}
                    href={`/shows/${s.id}`}
                    className="flex min-h-12 min-w-28 flex-col items-center justify-center rounded-xl border border-[#3B5BA8] px-3 py-1.5 text-white transition-colors hover:border-accent hover:bg-raised"
                  >
                    <span className="text-sm font-semibold">{formatTime(s.startsAt)}</span>
                    <span className="text-[10px] text-muted">
                      {s.language} {s.format} · from {formatPaise(s.minPricePaise)}
                    </span>
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
