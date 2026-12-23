import { z } from "zod";
import { seatLayoutSchema, layoutSeatIds } from "./seat-layout";
import { SHOW_FORMATS } from "./constants";

/** Indian GSTIN: 2-digit state code, PAN, entity number, Z, check character. */
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** A theatre owner's application (POST /partner/theatres) and profile edits. */
export const theatreProfileSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter the theatre's name" }).max(80),
  cityId: z.uuid({ error: "Choose a city" }),
  address: z.string().trim().min(8, { error: "Enter the full address" }).max(240),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, { error: "Enter a 6-digit PIN code" }),
  phone: z
    .string()
    .trim()
    .transform((p) => p.replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, { error: "Enter a 10-digit mobile number" })),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((g) => g === "" || GSTIN.test(g), { error: "That GSTIN doesn't look right (15 characters)" })
    .optional()
    .transform((g) => g || null),
});
export type TheatreProfileInput = z.input<typeof theatreProfileSchema>;

/** Max seats in one screen (a big multiplex hall is ~600). */
export const MAX_SCREEN_SEATS = 1000;

/** Create or edit a screen (name + seat layout). */
export const screenSchema = z
  .object({
    name: z.string().trim().min(1, { error: "Name the screen, e.g. Screen 1" }).max(40),
    layout: seatLayoutSchema,
  })
  .refine((s) => layoutSeatIds(s.layout).length > 0, { error: "Add at least one seat" })
  .refine((s) => layoutSeatIds(s.layout).length <= MAX_SCREEN_SEATS, { error: `At most ${MAX_SCREEN_SEATS} seats per screen` });
export type ScreenInput = z.infer<typeof screenSchema>;

export type TheatreStatus = "pending" | "active" | "suspended";

/** A theatre as its members see it in the partner panel. */
export interface PartnerTheatre {
  id: string;
  name: string;
  slug: string;
  status: TheatreStatus;
  role: "owner" | "staff";
  address: string;
  pincode: string | null;
  phone: string | null;
  gstin: string | null;
  convenienceFeePaise: number;
  city: { id: string; name: string; slug: string };
  screens: { id: string; name: string; capacity: number; isActive: boolean }[];
  createdAt: string;
}

/** Seat-layout builder: the seat types a theatre can use. */
export const SEAT_TYPE_OPTIONS = [
  { key: "classic", label: "Classic" },
  { key: "premium", label: "Premium" },
  { key: "recliner", label: "Recliner" },
  { key: "sofa", label: "Sofa" },
] as const;

// ---------- show scheduling ----------

/** Minutes kept free between two shows on a screen (cleaning, entry and exit). */
export const SHOW_GAP_MIN = 15;
/** Shows can be scheduled this far ahead. */
export const SCHEDULE_DAYS_AHEAD = 60;
/** Most shows one "Schedule shows" request may create. */
export const MAX_SHOWS_PER_REQUEST = 120;
/** Ticket price limits per seat, in paise (₹10 to ₹5,000). */
export const MIN_PRICE_PAISE = 1_000;
export const MAX_PRICE_PAISE = 500_000;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Pick a date" });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Enter a time like 18:30" });

/** POST /partner/theatres/:id/shows: one movie on one screen, every date × every time (India time). */
export const scheduleShowsSchema = z
  .object({
    movieId: z.uuid({ error: "Choose a movie" }),
    screenId: z.uuid({ error: "Choose a screen" }),
    language: z.string().trim().min(1, { error: "Choose a language" }).max(30),
    format: z.enum(SHOW_FORMATS),
    dates: z.array(isoDate).min(1, { error: "Pick at least one date" }).max(SCHEDULE_DAYS_AHEAD),
    times: z.array(hhmm).min(1, { error: "Add at least one show time" }).max(10),
    /** seat type -> price in paise; must cover every seat type of the screen. */
    prices: z.record(
      z.string(),
      z
        .number()
        .int()
        .min(MIN_PRICE_PAISE, { error: "At least ₹10" })
        .max(MAX_PRICE_PAISE, { error: "At most ₹5,000" }),
    ),
  })
  .refine((v) => new Set(v.dates).size * new Set(v.times).size <= MAX_SHOWS_PER_REQUEST, {
    error: `At most ${MAX_SHOWS_PER_REQUEST} shows at a time. Pick fewer dates or times.`,
    path: ["dates"],
  });
export type ScheduleShowsInput = z.infer<typeof scheduleShowsSchema>;

/** Why a requested show wasn't created. */
export type SkipReason = "past" | "too_far" | "clash";
export interface ScheduleResult {
  created: number;
  skipped: { startsAt: string; reason: SkipReason; clash?: { title: string; startsAt: string } }[];
}

/** A movie the theatre can schedule. */
export interface SchedulableMovie {
  id: string;
  title: string;
  languages: string[];
  durationMin: number;
  certificate: string | null;
  posterUrl: string | null;
  status: "now_showing" | "coming_soon";
  releaseDate: string | null;
}

/** A show in the partner panel's schedule. */
export interface PartnerShow {
  id: string;
  startsAt: string;
  endsAt: string;
  language: string;
  format: string;
  prices: Record<string, number>;
  status: "scheduled" | "cancelled";
  movie: { id: string; title: string; certificate: string | null };
  screen: { id: string; name: string; capacity: number };
  sold: number;
}

// ---------- sales ----------

/** Sales are grouped by show date (India time); at most this many days per report. */
export const SALES_MAX_DAYS = 31;

export interface SalesBooking {
  id: string;
  ticketCode: string | null;
  status: "confirmed" | "refunded";
  channel: "online" | "counter";
  seats: string[];
  ticketPaise: number;
  feePaise: number;
  confirmedAt: string | null;
  checkedInAt: string | null;
  show: { id: string; startsAt: string; movieTitle: string; screenName: string };
}

export interface SalesShow {
  id: string;
  startsAt: string;
  status: "scheduled" | "cancelled";
  movieTitle: string;
  screenName: string;
  capacity: number;
  tickets: number;
  ticketPaise: number;
  checkedIn: number;
}

export interface SalesReport {
  from: string;
  to: string;
  totals: {
    bookings: number;
    tickets: number;
    /** Ticket prices: the theatre's share. */
    ticketPaise: number;
    /** Convenience fees: Book It's share. */
    feePaise: number;
    checkedIn: number;
    refunded: number;
  };
  /** One entry per show date in the range that has shows. */
  days: { date: string; tickets: number; ticketPaise: number }[];
  shows: SalesShow[];
  bookings: SalesBooking[];
}

// ---------- gate check-in (QR scanner) ----------

/** POST /partner/checkin: the scanned QR text ("BOOKIT:CODE") or a typed ticket code. */
export const checkinSchema = z.object({ code: z.string().trim().min(4, { error: "Enter the ticket code" }).max(80) });

/** Gates open this long before a show starts. */
export const CHECKIN_OPENS_MIN = 120;

export interface CheckinTicket {
  ticketCode: string;
  seats: string[];
  /** First name only: enough to greet, no more personal data than needed. */
  firstName: string | null;
  movieTitle: string;
  screenName: string;
  theatreName: string;
  startsAt: string;
}

export type CheckinResult =
  | { result: "admitted"; ticket: CheckinTicket }
  | { result: "already"; ticket: CheckinTicket; checkedInAt: string }
  | { result: "too_early" | "show_over" | "show_cancelled" | "not_paid" | "refunded"; ticket: CheckinTicket }
  | { result: "not_found" };

// ---------- cancelling a show that has bookings ----------
/** Customers refunded per request: each refund is a call to Razorpay plus an email (Workers allow 50 calls). */
export const REFUND_BATCH = 10;

/** POST /partner/shows/:id/cancel and POST /partner/shows/:id/refunds */
export interface CancelShowResult {
  ok: true;
  /** Bookings cancelled with the show (all of them get a full refund). */
  bookings: number;
  /** Refunds still to send; the panel calls /refunds until this is 0 (an hourly job also finishes them). */
  remaining: number;
}

// ---------- staff ----------
export const MAX_STAFF_PER_THEATRE = 20;

export const addStaffSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email({ error: "Enter a valid email address" })),
});
export type AddStaffInput = z.infer<typeof addStaffSchema>;

/** GET /partner/theatres/:id/members */
export interface TheatreMember {
  userId: string;
  email: string;
  name: string | null;
  role: "owner" | "staff";
  /** False until they sign in for the first time. */
  signedIn: boolean;
  addedAt: string;
}
