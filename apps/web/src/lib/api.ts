/**
 * Server-side reads from the Book It API. All results are cached ("use cache"),
 * so browsing pages are served from cache instead of hitting the API per visit.
 * Live seat status is NOT here: the seat page fetches it from the browser.
 *
 * Pages are rendered on each visit (`await connection()`), and only this data is cached.
 * Reason: on Cloudflare Workers, re-building a pre-built page in the background hangs (Next.js
 * Cache Components + OpenNext), which showed visitors error 1101 once the old copy expired.
 * Each cached entry is a KV write when it refreshes (free plan: 1,000 writes/day), so keep
 * these lifetimes long: seat availability is live anyway and never comes from here.
 */
const CATALOG = { stale: 300, revalidate: 900, expire: 86_400 }; // refresh every 15 min
import { cacheLife } from "next/cache";
import type { City, Movie, MovieCard, ShowDetails, Showtimes } from "@bookit/shared";

/** Server-side base URL (can differ from the browser's in production). */
const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

export type { City, Movie, MovieCard, ShowDetails, Showtimes } from "@bookit/shared";

async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_URL}${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${path} failed: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function getCities(): Promise<City[]> {
  "use cache";
  cacheLife(CATALOG);
  return (await get<City[]>("/cities?v=3")) ?? [];
}

export async function getCity(slug: string): Promise<City | null> {
  "use cache";
  cacheLife(CATALOG);
  return (await getCities()).find((c) => c.slug === slug) ?? null;
}

export async function getMovies(city: string) {
  "use cache";
  cacheLife(CATALOG);
  return (
    (await get<{ nowShowing: MovieCard[]; comingSoon: MovieCard[] }>(`/movies?city=${encodeURIComponent(city)}`)) ?? {
      nowShowing: [],
      comingSoon: [],
    }
  );
}

export async function getMovie(slug: string): Promise<Movie | null> {
  "use cache";
  cacheLife(CATALOG);
  return get<Movie>(`/movies/${encodeURIComponent(slug)}`);
}

export async function getShowtimes(slug: string, city: string, date?: string): Promise<Showtimes | null> {
  "use cache";
  cacheLife(CATALOG);
  const q = new URLSearchParams({ city, ...(date ? { date } : {}) });
  return get<Showtimes>(`/movies/${encodeURIComponent(slug)}/showtimes?${q}`);
}

export async function getShow(showId: string): Promise<ShowDetails | null> {
  "use cache";
  cacheLife(CATALOG);
  return get<ShowDetails>(`/shows/${encodeURIComponent(showId)}`);
}
