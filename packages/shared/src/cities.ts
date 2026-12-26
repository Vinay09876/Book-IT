import type { City } from "./catalog";

/** Straight-line distance in km between two points (haversine). */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** A city that's open for booking within this distance wins over a nearer one that isn't. */
const PREFER_OPEN_WITHIN_KM = 50;

/**
 * The city for someone standing at (lat, lng): the nearest city, unless a city with
 * theatres is close enough (e.g. someone in Thane gets Mumbai). Null if none have coordinates.
 */
export function nearestCity(lat: number, lng: number, cities: City[]): City | null {
  const ranked = withDistance(lat, lng, cities);
  const open = ranked.find((r) => r.city.theatres > 0);
  if (open && open.km <= PREFER_OPEN_WITHIN_KM) return open.city;
  return ranked[0]?.city ?? null;
}

/** Cities with theatres, nearest first, measured from `from`. */
export function nearestOpenCities(from: City, cities: City[], count = 3) {
  if (from.lat == null || from.lng == null) return cities.filter((c) => c.theatres > 0).slice(0, count).map((city) => ({ city, km: null }));
  return withDistance(from.lat, from.lng, cities)
    .filter((r) => r.city.theatres > 0 && r.city.id !== from.id)
    .slice(0, count);
}

function withDistance(lat: number, lng: number, cities: City[]) {
  return cities
    .filter((c) => c.lat != null && c.lng != null)
    .map((city) => ({ city, km: distanceKm(lat, lng, city.lat!, city.lng!) }))
    .sort((a, b) => a.km - b.km);
}

/** Main film language by state, so its movies are offered first. Hindi markets are ordered by count. */
const STATE_LANGUAGE: Record<string, string> = {
  "Andhra Pradesh": "Telugu",
  Telangana: "Telugu",
  "Tamil Nadu": "Tamil",
  Puducherry: "Tamil",
  Karnataka: "Kannada",
  Kerala: "Malayalam",
  "West Bengal": "Bengali",
  Gujarat: "Gujarati",
  Odisha: "Odia",
  Punjab: "Punjabi",
  Assam: "Assamese",
};

export const localLanguage = (state: string): string | undefined => STATE_LANGUAGE[state];
