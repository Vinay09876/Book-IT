/** What the public catalogue endpoints return (apps/api/src/routes/catalog.ts), for the website and the app. */
import type { DemandPricing } from "./pricing";
import type { SeatLayout, ShowPrices } from "./seat-layout";

export interface City {
  id: string;
  name: string;
  slug: string;
  state: string;
  lat: number | null;
  lng: number | null;
  /** Theatres open for booking here; 0 = not in this city yet. */
  theatres: number;
}

export interface MovieCard {
  id: string;
  slug: string;
  title: string;
  posterUrl: string | null;
  certificate: string | null;
  languages: string[];
  genres: string[];
  durationMin: number;
  releaseDate: string | null;
}

export interface Movie extends MovieCard {
  synopsis: string | null;
  /** Link to where the synopsis came from (credited on the page); null = our own text. */
  synopsisSource: string | null;
  backdropUrl: string | null;
  trailerUrl: string | null;
  cast: { name: string; role?: string; photoUrl?: string }[];
  status: "draft" | "coming_soon" | "now_showing" | "archived";
}

export interface Showtimes {
  dates: string[];
  date: string | null;
  theatres: {
    id: string;
    name: string;
    slug: string;
    address: string;
    shows: { id: string; startsAt: string; language: string; format: string; minPricePaise: number }[];
  }[];
}

/** GET /movies?city= */
export interface CityMovies {
  nowShowing: MovieCard[];
  comingSoon: MovieCard[];
}

/** GET /shows/:id: everything the seat page needs except live seat status. */
export interface ShowDetails {
  id: string;
  startsAt: string;
  endsAt: string;
  language: string;
  format: string;
  prices: ShowPrices;
  /** Optional: prices rise as seats sell (see effectivePrices). */
  demandPricing?: DemandPricing | null;
  status: "scheduled" | "cancelled";
  movie: { slug: string; title: string; certificate: string | null; durationMin: number };
  theatre: { name: string; address: string; convenienceFeePaise: number };
  city: { name: string; slug: string };
  screen: { name: string; layout: SeatLayout };
}
