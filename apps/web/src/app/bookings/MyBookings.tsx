"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatPaise, type BookingSummary } from "@bookit/shared";
import { Poster } from "@/components/Poster";
import { formatDay, formatTime } from "@/lib/format";
import { API_URL, loginHref, useSession } from "@/lib/session";

type Load = { state: "loading" } | { state: "error" } | { state: "ok"; list: BookingSummary[]; now: number };

/** The user's tickets, fetched in the browser with the login cookie (personal data is never cached on the server). */
export function MyBookings() {
  const { status, user } = useSession();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  const fetchList = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/bookings`, { credentials: "include", cache: "no-store" });
      if (!res.ok) return setLoad({ state: "error" });
      const { bookings } = (await res.json()) as { bookings: BookingSummary[] };
      setLoad({ state: "ok", list: bookings, now: Date.now() });
    } catch {
      setLoad({ state: "error" });
    }
  }, []);

  useEffect(() => {
    if (status !== "ready" || !user) return;
    const t = setTimeout(() => void fetchList(), 0);
    return () => clearTimeout(t);
  }, [status, user, fetchList]);

  if (status === "ready" && !user)
    return (
      <Box>
        <p className="text-fg2">Sign in to see your tickets.</p>
        <Link href={loginHref("/bookings")} className="font-semibold text-accent-soft">
          Sign in
        </Link>
      </Box>
    );
  if (status === "loading" || load.state === "loading")
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl bg-panel" />
        ))}
      </div>
    );
  if (load.state === "error")
    return (
      <Box>
        <p className="text-fg2">Couldn’t load your bookings.</p>
        <button type="button" onClick={() => void fetchList()} className="font-semibold text-accent-soft">
          Try again
        </button>
      </Box>
    );

  // A show counts as upcoming until 3 hours after it starts (people check the ticket during the show).
  const cutoff = load.now - 3 * 3_600_000;
  const isUpcoming = (b: BookingSummary) => b.status === "confirmed" && new Date(b.show.startsAt).getTime() >= cutoff;
  const upcoming = load.list.filter(isUpcoming).reverse(); // soonest first
  const past = load.list.filter((b) => !isUpcoming(b)); // past shows, refunds and cancellations

  if (!load.list.length)
    return (
      <Box>
        <p className="text-fg2">No bookings yet.</p>
        <Link href="/" className="font-semibold text-accent-soft">
          Find a movie
        </Link>
      </Box>
    );

  return (
    <div className="flex flex-col gap-8">
      <Section title="Upcoming" list={upcoming} empty="No upcoming shows." />
      {past.length > 0 && <Section title="Past & refunded" list={past} dim />}
    </div>
  );
}

function Section({ title, list, empty, dim }: { title: string; list: BookingSummary[]; empty?: string; dim?: boolean }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold tracking-wider text-muted uppercase">{title}</h2>
      {list.length === 0 && empty ? <p className="text-sm text-fg2">{empty}</p> : null}
      <ul className="flex flex-col gap-3">
        {list.map((b) => (
          <li key={b.id}>
            <Link
              href={`/bookings/${b.id}`}
              className={`flex gap-4 rounded-2xl border border-edge bg-panel p-3 hover:border-accent ${dim ? "opacity-70" : ""}`}
            >
              <Poster title={b.movie.title} slug={b.movie.slug} posterUrl={b.movie.posterUrl} size="sm" className="w-20 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate font-semibold text-white">{b.movie.title}</span>
                  <StatusBadge status={b.status} />
                </div>
                <span className="text-sm text-fg2">
                  {formatDay(b.show.startsAt)} · {formatTime(b.show.startsAt)}
                </span>
                <span className="truncate text-sm text-muted">{b.theatre.name}</span>
                <span className="mt-auto text-xs text-muted">
                  {b.seatIds.length} seat{b.seatIds.length > 1 ? "s" : ""}: {b.seatIds.join(", ")} · {formatPaise(b.totalPaise)}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StatusBadge({ status }: { status: BookingSummary["status"] }) {
  const map: Partial<Record<BookingSummary["status"], [string, string]>> = {
    confirmed: ["Confirmed", "bg-emerald-400/15 text-emerald-300"],
    refunded: ["Refunded", "bg-warn/15 text-warn-fg"],
    failed: ["Failed", "bg-warn/15 text-warn-fg"],
    cancelled: ["Show cancelled", "bg-warn/15 text-warn-fg"],
  };
  const [label, cls] = map[status] ?? [status, "bg-raised text-fg2"];
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>;
}

function Box({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col items-start gap-2 rounded-2xl border border-edge bg-panel p-6">{children}</div>;
}
