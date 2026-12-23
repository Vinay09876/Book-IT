"use client";
/** Browser calls to the partner and admin API (cookies included, JSON in and out). */
import { API_URL } from "./session";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public details?: { path?: (string | number)[]; message: string }[],
  ) {
    super(code);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    credentials: "include",
    cache: "no-store",
    headers: init.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; details?: ApiError["details"] };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `http_${res.status}`, data.details);
  return data;
}

/** First validation message per form field, from a 400 response. */
export function fieldErrors(e: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (e instanceof ApiError) for (const d of e.details ?? []) out[String(d.path?.[0] ?? "_")] ??= d.message;
  return out;
}

const MESSAGES: Record<string, string> = {
  unauthorized: "Please sign in again.",
  forbidden: "You don’t have access to this.",
  owner_only: "Only the theatre owner can change this.",
  not_found: "Not found. It may have been removed.",
  name_taken: "Another screen in this theatre already has that name.",
  screen_has_shows: "This screen has shows scheduled, so its seats can’t change. You can still rename it.",
  city_locked: "An approved theatre can’t move to another city. Please contact support.",
  too_many_pending: "You already have 3 theatres waiting for approval.",
  invalid_body: "Please check the highlighted fields.",
  show_started: "This show has already started.",
  show_not_cancelled: "This show isn’t cancelled.",
  show_cancelled: "This show was cancelled.",
  invalid_week: "That isn’t a valid week.",
  week_not_over: "This week isn’t over yet. Pay it from Monday.",
  no_bank_details: "This theatre hasn’t added its bank account yet.",
  nothing_owed: "Nothing is owed for this week.",
  already_paid: "This week is already marked as paid.",
  already_member: "This person is already part of your theatre.",
  too_many_staff: "A theatre can have up to 20 staff. Remove someone first.",
  movie_exists: "This movie is already in Book It.",
  duration_locked: "Shows are scheduled for this movie, so its running time can’t change now.",
  counter_closed: "Counter sales for this show have closed.",
  hold_expired: "The seats were held too long and were given back. Select them again.",
  seats_taken: "Some of these seats were just sold. Pick other seats.",
  unavailable: "Some of these seats were just taken. Pick other seats.",
  invalid_seats: "Those seats aren’t on this screen.",
  wikidata_unavailable: "Couldn’t reach Wikidata. Try again in a minute, or enter the details yourself.",
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return MESSAGES[e.code] ?? "Something went wrong. Please try again.";
  return "Couldn’t reach Book It. Check your connection and try again.";
}
