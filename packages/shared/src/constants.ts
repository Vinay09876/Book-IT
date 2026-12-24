/** How long selected seats are held while the customer pays. */
export const SEAT_HOLD_MINUTES = 8;
export const SEAT_HOLD_MS = SEAT_HOLD_MINUTES * 60 * 1000;

/** Max seats in one booking (anti-hoarding). */
export const MAX_SEATS_PER_BOOKING = 10;

/** Display timezone. DB stores UTC. */
export const APP_TIMEZONE = "Asia/Kolkata";

export const USER_ROLES = ["customer", "partner", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const THEATRE_MEMBER_ROLES = ["owner", "staff"] as const;
export type TheatreMemberRole = (typeof THEATRE_MEMBER_ROLES)[number];

export const BOOKING_STATUSES = [
  "pending", // seats held, awaiting payment
  "confirmed",
  "expired", // hold timed out without payment
  "failed",
  "cancelled",
  "refunded",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_CHANNELS = ["online", "counter"] as const;
export type BookingChannel = (typeof BOOKING_CHANNELS)[number];

export const CERTIFICATES = ["U", "UA", "UA7+", "UA13+", "UA16+", "A", "S"] as const;
export type Certificate = (typeof CERTIFICATES)[number];

export const SHOW_FORMATS = ["2D", "3D", "IMAX 2D", "IMAX 3D", "4DX"] as const;
export type ShowFormat = (typeof SHOW_FORMATS)[number];

/**
 * The name customers' bank/UPI statements show for our payments (Razorpay "billing name").
 * Razorpay requires it to match the owner's PAN while Book It is run by an individual.
 * Change it here if Razorpay later approves "Book It" (e.g. after registering the business).
 */
export const STATEMENT_NAME = "Vinay Srinivas Ippakayala";
