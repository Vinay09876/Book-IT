"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { BookingSummary } from "@bookit/shared";
import { formatDay, formatTime } from "@/lib/format";
import { API_URL, useSession } from "@/lib/session";

/** A show counts as "still to watch" until this long after it starts. */
const STILL_UPCOMING_MS = 30 * 60_000;
const seenKey = (slug: string) => `bookit.alreadyBooked.${slug}`;

/**
 * Opening a movie you already hold upcoming tickets for shows a reminder, so nobody pays
 * twice by mistake. Shown once per visit per movie: "Book more tickets" doesn't ask again.
 */
export function AlreadyBooked({ movieSlug, movieTitle }: { movieSlug: string; movieTitle: string }) {
  const { user } = useSession();
  const [found, setFound] = useState<BookingSummary[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!user) return;
    try {
      if (sessionStorage.getItem(seenKey(movieSlug))) return;
    } catch {}
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/bookings`, { credentials: "include", cache: "no-store" });
        if (!res.ok) return;
        const { bookings } = (await res.json()) as { bookings: BookingSummary[] };
        const now = Date.now();
        const upcoming = bookings
          .filter(
            (b) =>
              b.status === "confirmed" &&
              b.movie.slug === movieSlug &&
              new Date(b.show.startsAt).getTime() + STILL_UPCOMING_MS > now,
          )
          .sort((a, b) => a.show.startsAt.localeCompare(b.show.startsAt));
        if (!cancelled && upcoming.length) setFound(upcoming);
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [user, movieSlug]);

  useEffect(() => {
    if (found.length && !dialog.current?.open) dialog.current?.showModal();
  }, [found]);

  function remember() {
    try {
      sessionStorage.setItem(seenKey(movieSlug), "1");
    } catch {}
  }

  if (!found.length) return null;
  const shown = found.slice(0, 3);
  const ticketsHref = found.length === 1 ? `/bookings/${found[0]!.id}` : "/bookings";

  return (
    <dialog
      ref={dialog}
      onClose={remember}
      aria-labelledby="already-booked-title"
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl border border-edge bg-panel p-0 text-fg shadow-2xl shadow-black/60 backdrop:bg-black/70"
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-2">
          <span className="flex size-11 items-center justify-center rounded-full bg-accent/15" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7FA6FF" strokeWidth="2">
              <path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 1 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <h2 id="already-booked-title" className="font-display text-xl font-semibold text-white">
            You already have tickets for {movieTitle}
          </h2>
        </div>

        <ul className="flex flex-col gap-2">
          {shown.map((b) => (
            <li key={b.id} className="rounded-xl border border-edge bg-raised px-4 py-3 text-sm">
              <p className="font-semibold text-white">
                {formatDay(b.show.startsAt)} · {formatTime(b.show.startsAt)}
              </p>
              <p className="text-fg2">
                {b.theatre.name} · {b.seatIds.length} {b.seatIds.length === 1 ? "seat" : "seats"} ({b.seatIds.join(", ")})
              </p>
            </li>
          ))}
          {found.length > shown.length && (
            <li className="text-sm text-muted">and {found.length - shown.length} more</li>
          )}
        </ul>

        <div className="flex flex-col gap-3">
          <Link
            href={ticketsHref}
            onClick={remember}
            className="flex min-h-12 items-center justify-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-soft"
          >
            {found.length === 1 ? "View my ticket" : "View my tickets"}
          </Link>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="flex min-h-12 items-center justify-center rounded-xl border border-edge bg-raised px-5 font-medium text-fg hover:border-accent"
          >
            Book more tickets
          </button>
        </div>
      </div>
    </dialog>
  );
}
