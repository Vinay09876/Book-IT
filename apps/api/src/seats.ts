import type { Bindings } from "./types";

/** The ShowSeats Durable Object for a show (one per show, created on first use). */
export const seatsFor = (env: Bindings, showId: string) => env.SHOW_SEATS.get(env.SHOW_SEATS.idFromName(showId));
