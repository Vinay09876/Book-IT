import { z } from "zod";
import { MAX_SEATS_PER_BOOKING } from "./constants";

export const holdSeatsRequestSchema = z.object({
  seatIds: z.array(z.string().min(1)).min(1).max(MAX_SEATS_PER_BOOKING),
});
export type HoldSeatsRequest = z.infer<typeof holdSeatsRequestSchema>;

/** Live seat status for one show, as returned by the ShowSeats Durable Object. */
export type SeatStatus = "available" | "held" | "sold";

export interface ShowSeatState {
  /** Seats that are not available. Seats missing from this map are available. */
  seats: Record<string, Exclude<SeatStatus, "available">>;
  /** Seat ids held by the requesting user (so the UI can show them as "selected"). */
  mine: string[];
}

export type HoldResult =
  | {
      ok: true;
      holdId: string;
      seatIds: string[];
      expiresAt: number;
      /** Seats sold when the hold was made (fixes the demand-pricing price). */
      soldAtHold?: number;
      /** Price per seat type this hold will be charged (added by the API, not the seat object). */
      prices?: Record<string, number>;
    }
  | { ok: false; reason: "unavailable"; unavailable: string[] }
  | { ok: false; reason: "too_many" | "invalid_seats" | "already_holding" };

/**
 * Live seat updates over WebSocket (GET /shows/:id/live).
 * Each viewer first gets "hello" with their own anonymous tag, then a "state" after every change.
 * Held seats carry the holder's tag, so a viewer can tell their own held seats from others'.
 */
export type LiveSeatMessage =
  | { type: "hello"; me: string | null }
  | { type: "state"; sold: string[]; held: Record<string, string> };

export interface ApiError {
  error: string;
  details?: unknown;
}
