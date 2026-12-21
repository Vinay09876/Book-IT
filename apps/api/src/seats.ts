import type { Bindings } from "./types";

/**
 * The ShowSeats Durable Object for a show (one per show, created on first use).
 * getByName lets the object read its own name (the show id) to load sold seats from the database.
 */
export const seatsFor = (env: Bindings, showId: string) => env.SHOW_SEATS.getByName(showId);
