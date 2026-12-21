"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { City } from "@/lib/api";
import { nearestCity } from "@/lib/cities";

type Locate = { state: "idle" } | { state: "busy" } | { state: "error"; message: string };

/** Choose a city: detect location, search, cities open for booking, then every other city. */
export function CityPicker({ cities }: { cities: City[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [locate, setLocate] = useState<Locate>({ state: "idle" });

  const q = query.trim().toLowerCase();
  const matches = useMemo(
    () => (q ? cities.filter((c) => c.name.toLowerCase().includes(q) || c.state.toLowerCase().includes(q)) : cities),
    [cities, q],
  );
  const open = matches.filter((c) => c.theatres > 0);
  const others = matches.filter((c) => c.theatres === 0);

  function detect() {
    if (!("geolocation" in navigator)) {
      setLocate({ state: "error", message: "Your browser can’t share its location. Please pick your city below." });
      return;
    }
    setLocate({ state: "busy" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const city = nearestCity(pos.coords.latitude, pos.coords.longitude, cities);
        if (!city) {
          setLocate({ state: "error", message: "We couldn’t match your location to a city. Please pick it below." });
          return;
        }
        router.push(`/${city.slug}`);
      },
      (err) =>
        setLocate({
          state: "error",
          message:
            err.code === err.PERMISSION_DENIED
              ? "Location access is blocked. Allow it for this site in your browser settings, or pick your city below."
              : "We couldn’t get your location just now. Please try again, or pick your city below.",
        }),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 },
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={detect}
          disabled={locate.state === "busy"}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-70"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="3.5" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            <circle cx="12" cy="12" r="7.5" />
          </svg>
          {locate.state === "busy" ? "Finding you…" : "Detect my location"}
        </button>
        {locate.state === "error" && (
          <p role="alert" className="rounded-xl border border-warn/40 bg-panel p-3 text-sm text-warn-fg">
            {locate.message}
          </p>
        )}
        <label className="sr-only" htmlFor="city-search">
          Search for your city
        </label>
        <input
          id="city-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for your city"
          autoComplete="off"
          className="min-h-12 rounded-xl border border-edge bg-field px-4 text-fg placeholder:text-muted focus:border-accent"
        />
      </div>

      {open.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="open-cities">
          <h2 id="open-cities" className="text-sm font-semibold tracking-wide text-muted uppercase">
            Book tickets now
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {open.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/${c.slug}`}
                  className="flex min-h-16 flex-col justify-center rounded-xl border border-edge bg-panel px-4 py-3 hover:border-accent"
                >
                  <span className="font-semibold text-white">{c.name}</span>
                  <span className="text-xs text-muted">
                    {c.theatres} {c.theatres === 1 ? "theatre" : "theatres"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="other-cities">
          <h2 id="other-cities" className="text-sm font-semibold tracking-wide text-muted uppercase">
            More cities · coming soon
          </h2>
          <ul className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
            {others.map((c) => (
              <li key={c.id}>
                <Link href={`/${c.slug}`} className="flex min-h-11 flex-col justify-center py-1 text-fg2 hover:text-white">
                  <span>{c.name}</span>
                  <span className="text-xs text-muted">{c.state}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {matches.length === 0 && (
        <p className="rounded-xl border border-edge bg-panel p-4 text-fg2">
          No city matches “{query.trim()}”. We’re adding more cities as theatres join Book It.
        </p>
      )}
    </div>
  );
}
