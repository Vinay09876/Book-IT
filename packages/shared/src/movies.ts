import { z } from "zod";
import { CERTIFICATES } from "./constants";

/**
 * Movies as the admin manages them (GET/POST/PATCH /admin/movies).
 * Status: draft = hidden; coming_soon = listed under "Coming soon" until its release date; now_showing; archived = no new shows.
 */
export const MOVIE_STATUSES = ["draft", "coming_soon", "now_showing", "archived"] as const;
export type MovieStatus = (typeof MOVIE_STATUSES)[number];

/** Today's date in India, YYYY-MM-DD (India has no daylight saving: always UTC+5:30). */
export const indiaToday = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);

/**
 * Is the movie really still to come? The status alone isn't enough: nobody edits it on release day.
 * From its release date (India) on, a movie is only listed where a theatre has shows for it.
 */
export const isUpcoming = (m: { status: string; releaseDate: string | null }, today = indiaToday()) =>
  m.status === "coming_soon" && (!m.releaseDate || m.releaseDate > today);

/** Languages offered as quick choices in the admin form (others can be typed). */
export const COMMON_LANGUAGES = [
  "Hindi",
  "Telugu",
  "Tamil",
  "Malayalam",
  "Kannada",
  "English",
  "Bengali",
  "Marathi",
  "Punjabi",
  "Gujarati",
  "Odia",
] as const;

const text = (max: number) => z.string().trim().max(max);
const name = z.string().trim().min(1).max(80);

export const movieInputSchema = z.object({
  title: z.string().trim().min(1, { error: "Enter the movie's title" }).max(120),
  status: z.enum(MOVIE_STATUSES),
  releaseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Choose the release date" })
    .nullable(),
  durationMin: z
    .number({ error: "Enter the running time in minutes" })
    .int()
    .min(30, { error: "Running time must be at least 30 minutes" })
    .max(300, { error: "Running time can be at most 300 minutes" }),
  languages: z.array(name.max(30)).min(1, { error: "Choose at least one language" }).max(12),
  genres: z.array(name.max(30)).max(5, { error: "At most 5 genres" }),
  certificate: z.enum(CERTIFICATES).nullable(),
  synopsis: text(2000).nullable(),
  /** Where the synopsis came from (a Wikipedia page link, credited on the movie page). */
  synopsisSource: z.url().max(500).nullable(),
  cast: z.array(z.object({ name, role: name.optional() })).max(20),
  trailerUrl: z
    .url({ error: "Paste the full YouTube link" })
    .max(300)
    .refine((u) => /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(u), { error: "Paste a YouTube link" })
    .nullable(),
  wikidataId: z
    .string()
    .regex(/^Q\d{1,12}$/)
    .nullable(),
});
export type MovieInput = z.infer<typeof movieInputSchema>;

/** GET /admin/movies (list). */
export interface AdminMovieRow {
  id: string;
  title: string;
  slug: string;
  status: MovieStatus;
  releaseDate: string | null;
  durationMin: number;
  languages: string[];
  certificate: string | null;
  posterUrl: string | null;
  hasSynopsis: boolean;
  /** Scheduled shows still to come, across all theatres. */
  upcomingShows: number;
}

/** GET /admin/movies/:id */
export interface AdminMovie extends MovieInput {
  id: string;
  slug: string;
  posterUrl: string | null;
}

/** GET /admin/wikidata/search?q= */
export interface WikidataHit {
  wikidataId: string;
  title: string;
  description: string | null;
  /** Set when this film is already in Book It. */
  movieId: string | null;
}

/** GET /admin/wikidata/:qid → a filled-in form to check before saving. */
export type MovieDraft = MovieInput & { movieId: string | null };
