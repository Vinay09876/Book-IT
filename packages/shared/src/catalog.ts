/** What the public catalogue endpoints return (apps/api/src/routes/catalog.ts), for the website and the app. */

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
