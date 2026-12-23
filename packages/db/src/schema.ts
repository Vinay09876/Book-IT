/**
 * Database schema (PostgreSQL via Drizzle).
 * Column names are written in camelCase here and stored as snake_case (casing: "snake_case").
 * Money = integer paise. Times = timestamptz (UTC).
 */
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  BOOKING_CHANNELS,
  BOOKING_STATUSES,
  CERTIFICATES,
  SHOW_FORMATS,
  THEATRE_MEMBER_ROLES,
  USER_ROLES,
  type DemandPricing,
  type SeatLayout,
  type ShowPrices,
} from "@bookit/shared";

// ---------- enums ----------
export const userRole = pgEnum("user_role", USER_ROLES);
export const theatreMemberRole = pgEnum("theatre_member_role", THEATRE_MEMBER_ROLES);
export const theatreStatus = pgEnum("theatre_status", ["pending", "active", "suspended"]);
export const movieStatus = pgEnum("movie_status", ["draft", "coming_soon", "now_showing", "archived"]);
export const certificate = pgEnum("certificate", CERTIFICATES);
export const showFormat = pgEnum("show_format", SHOW_FORMATS);
export const showStatus = pgEnum("show_status", ["scheduled", "cancelled"]);
export const bookingStatus = pgEnum("booking_status", BOOKING_STATUSES);
export const bookingChannel = pgEnum("booking_channel", BOOKING_CHANNELS);

const id = () => uuid().primaryKey().defaultRandom();
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------- users & auth ----------
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text().notNull(),
    emailVerified: boolean().notNull().default(false),
    name: text(),
    phone: text(),
    avatarUrl: text(),
    role: userRole().notNull().default("customer"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)],
);

/** Login sessions (opaque token hash stored, never the raw token). */
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    userAgent: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("sessions_token_uq").on(t.tokenHash), index("sessions_user_idx").on(t.userId)],
);

/** Email one-time codes (hashed). */
export const emailOtps = pgTable(
  "email_otps",
  {
    id: id(),
    email: text().notNull(),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    /** sha256 of the requester's IP, to limit how many codes one network can request. */
    ipHash: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("email_otps_email_idx").on(sql`lower(${t.email})`), index("email_otps_ip_idx").on(t.ipHash, t.createdAt)],
);

// ---------- places ----------
export const cities = pgTable("cities", {
  id: id(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  state: text().notNull(),
  /** City centre, used to find the nearest city to a visitor. */
  latitude: doublePrecision(),
  longitude: doublePrecision(),
  isActive: boolean().notNull().default(true),
  createdAt: createdAt(),
});

export const theatres = pgTable(
  "theatres",
  {
    id: id(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    name: text().notNull(),
    slug: text().notNull().unique(),
    address: text().notNull(),
    pincode: text(),
    latitude: text(),
    longitude: text(),
    phone: text(),
    gstin: text(),
    amenities: text().array().notNull().default(sql`'{}'::text[]`),
    status: theatreStatus().notNull().default("pending"),
    /** Convenience fee charged per ticket for this theatre, in paise. */
    convenienceFeePaise: integer().notNull().default(0),
    /** Bank account for weekly payouts (set by the owner in the Partner Panel). */
    payoutAccountName: text(),
    payoutAccountNumber: text(),
    payoutIfsc: text(),
    payoutDetailsUpdatedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("theatres_city_idx").on(t.cityId, t.status)],
);

export const theatreMembers = pgTable(
  "theatre_members",
  {
    theatreId: uuid()
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: theatreMemberRole().notNull().default("staff"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.theatreId, t.userId] }), index("theatre_members_user_idx").on(t.userId)],
);

export const screens = pgTable(
  "screens",
  {
    id: id(),
    theatreId: uuid()
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    name: text().notNull(),
    layout: jsonb().$type<SeatLayout>().notNull(),
    /** Denormalised count of seats in `layout`, for listings. */
    capacity: integer().notNull(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("screens_theatre_name_uq").on(t.theatreId, t.name)],
);

// ---------- catalogue ----------
export const movies = pgTable(
  "movies",
  {
    id: id(),
    title: text().notNull(),
    slug: text().notNull().unique(),
    synopsis: text(),
    /** Where the synopsis came from (e.g. a Wikipedia page, shown with credit). Null = written by us. */
    synopsisSource: text(),
    durationMin: integer().notNull(),
    languages: text().array().notNull(),
    genres: text().array().notNull().default(sql`'{}'::text[]`),
    cast: jsonb().$type<{ name: string; role?: string; photoUrl?: string }[]>().notNull().default([]),
    certificate: certificate(),
    releaseDate: date(),
    posterUrl: text(),
    backdropUrl: text(),
    trailerUrl: text(),
    /** Wikidata item id (e.g. "Q123456"), used for metadata auto-fill. */
    wikidataId: text().unique(),
    status: movieStatus().notNull().default("draft"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("movies_status_idx").on(t.status, t.releaseDate)],
);

export const shows = pgTable(
  "shows",
  {
    id: id(),
    movieId: uuid()
      .notNull()
      .references(() => movies.id),
    screenId: uuid()
      .notNull()
      .references(() => screens.id),
    /** Denormalised for fast "shows in theatre / city" queries. */
    theatreId: uuid()
      .notNull()
      .references(() => theatres.id),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    language: text().notNull(),
    format: showFormat().notNull().default("2D"),
    /** seatType -> price in paise */
    prices: jsonb().$type<ShowPrices>().notNull(),
    /** Optional rule that raises prices as the show fills up (null = fixed prices). */
    demandPricing: jsonb().$type<DemandPricing>(),
    status: showStatus().notNull().default("scheduled"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("shows_movie_time_idx").on(t.movieId, t.startsAt),
    index("shows_theatre_time_idx").on(t.theatreId, t.startsAt),
    // One scheduled show per screen and start time (a cancelled show's slot can be used again).
    uniqueIndex("shows_screen_start_uq").on(t.screenId, t.startsAt).where(sql`${t.status} = 'scheduled'`),
    check("shows_time_order_ck", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

// ---------- bookings & payments ----------
export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    /** Null for walk-in counter sales without an account. */
    userId: uuid().references(() => users.id),
    showId: uuid()
      .notNull()
      .references(() => shows.id),
    seatIds: text().array().notNull(),
    status: bookingStatus().notNull().default("pending"),
    channel: bookingChannel().notNull().default("online"),
    ticketAmountPaise: integer().notNull(),
    convenienceFeePaise: integer().notNull().default(0),
    totalPaise: integer().notNull(),
    /** seat type -> price per seat this booking was charged (fixed when the seats were held). */
    pricesPaid: jsonb().$type<ShowPrices>(),
    /** Counter sales: cash, upi or card (taken by the theatre). */
    counterPaymentMethod: text(),
    /** Hold id from the ShowSeats Durable Object. */
    holdId: text(),
    holdExpiresAt: timestamp({ withTimezone: true }),
    paymentProvider: text(),
    paymentOrderId: text(),
    paymentId: text(),
    /** Short code printed on the ticket / encoded in the QR. Set when confirmed. */
    ticketCode: text(),
    /** Staff member who sold a counter booking. */
    soldByUserId: uuid().references(() => users.id),
    customerName: text(),
    customerPhone: text(),
    customerEmail: text(),
    confirmedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    checkedInAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("bookings_user_idx").on(t.userId, t.createdAt),
    index("bookings_show_idx").on(t.showId, t.status),
    uniqueIndex("bookings_ticket_code_uq").on(t.ticketCode),
    uniqueIndex("bookings_payment_order_uq").on(t.paymentOrderId),
    check("bookings_total_ck", sql`${t.totalPaise} = ${t.ticketAmountPaise} + ${t.convenienceFeePaise}`),
  ],
);

/**
 * One row per sold seat. The unique (show, seat) index is the database-level
 * guarantee against double selling, on top of the Durable Object hold.
 */
export const bookedSeats = pgTable(
  "booked_seats",
  {
    showId: uuid()
      .notNull()
      .references(() => shows.id),
    seatId: text().notNull(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    seatType: text().notNull(),
    pricePaise: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.showId, t.seatId] }), index("booked_seats_booking_idx").on(t.bookingId)],
);

/**
 * Money sent to a theatre for one week of shows (Monday to Sunday, India time). Recorded by an
 * admin after making the bank transfer; one row per theatre and week.
 */
export const payouts = pgTable(
  "payouts",
  {
    id: id(),
    theatreId: uuid()
      .notNull()
      .references(() => theatres.id),
    /** Monday of the week (India date). */
    weekStart: date().notNull(),
    amountPaise: integer().notNull(),
    tickets: integer().notNull(),
    /** Bank transfer reference (UTR). */
    reference: text(),
    /** Last 4 digits of the account the money went to. */
    accountLast4: text(),
    paidByUserId: uuid().references(() => users.id),
    paidAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payouts_theatre_week_uq").on(t.theatreId, t.weekStart)],
);

/**
 * Problems for the admin to know about: API crashes, failed refunds, and the hourly health
 * check's findings. Unsent rows (alertedAt null) go out in the next hourly alert email.
 * `key` lets a lasting problem (e.g. "web_down") alert at most once a day.
 */
export const appErrors = pgTable(
  "app_errors",
  {
    id: id(),
    key: text().notNull(),
    message: text().notNull(),
    detail: text(),
    alertedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("app_errors_key_idx").on(t.key, t.createdAt),
    // At most one unsent row per problem, even when the same crash hits many requests at once.
    uniqueIndex("app_errors_unsent_key_uq").on(t.key).where(sql`${t.alertedAt} is null`),
  ],
);

/**
 * Failed API requests, read by `npm run logs:failures`: what failed, for whom, and why.
 * Successful requests are not stored (they are in Cloudflare's Workers logs). Kept 14 days.
 * No personal data: user id only, never names, emails, phone numbers or request bodies.
 */
export const requestLogs = pgTable(
  "request_logs",
  {
    id: id(),
    /** Cloudflare Ray id when available: the same id appears in Cloudflare's own logs. */
    requestId: text().notNull(),
    method: text().notNull(),
    path: text().notNull(),
    status: integer().notNull(),
    /** The API's error code, e.g. "seats_taken", "invalid_body", "internal_error". */
    errorCode: text(),
    /** Why, in words: validation messages, or the crash message. */
    message: text(),
    /** Crash stack trace (server errors only). */
    detail: text(),
    userId: uuid(),
    durationMs: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("request_logs_created_idx").on(t.createdAt), index("request_logs_request_idx").on(t.requestId)],
);

/** Raw payment webhook events. Unique event id makes webhook handling idempotent. */
export const paymentEvents = pgTable("payment_events", {
  id: id(),
  provider: text().notNull(),
  eventId: text().notNull().unique(),
  type: text().notNull(),
  payload: jsonb().notNull(),
  processedAt: timestamp({ withTimezone: true }),
  createdAt: createdAt(),
});

// ---------- relations (for Drizzle relational queries) ----------
export const usersRelations = relations(users, ({ many }) => ({
  bookings: many(bookings, { relationName: "customer" }),
  memberships: many(theatreMembers),
}));

export const citiesRelations = relations(cities, ({ many }) => ({ theatres: many(theatres) }));

export const theatresRelations = relations(theatres, ({ one, many }) => ({
  city: one(cities, { fields: [theatres.cityId], references: [cities.id] }),
  screens: many(screens),
  shows: many(shows),
  members: many(theatreMembers),
}));

export const theatreMembersRelations = relations(theatreMembers, ({ one }) => ({
  theatre: one(theatres, { fields: [theatreMembers.theatreId], references: [theatres.id] }),
  user: one(users, { fields: [theatreMembers.userId], references: [users.id] }),
}));

export const screensRelations = relations(screens, ({ one, many }) => ({
  theatre: one(theatres, { fields: [screens.theatreId], references: [theatres.id] }),
  shows: many(shows),
}));

export const moviesRelations = relations(movies, ({ many }) => ({ shows: many(shows) }));

export const showsRelations = relations(shows, ({ one, many }) => ({
  movie: one(movies, { fields: [shows.movieId], references: [movies.id] }),
  screen: one(screens, { fields: [shows.screenId], references: [screens.id] }),
  theatre: one(theatres, { fields: [shows.theatreId], references: [theatres.id] }),
  bookings: many(bookings),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  user: one(users, { fields: [bookings.userId], references: [users.id], relationName: "customer" }),
  show: one(shows, { fields: [bookings.showId], references: [shows.id] }),
  seats: many(bookedSeats),
}));

export const bookedSeatsRelations = relations(bookedSeats, ({ one }) => ({
  booking: one(bookings, { fields: [bookedSeats.bookingId], references: [bookings.id] }),
  show: one(shows, { fields: [bookedSeats.showId], references: [shows.id] }),
}));
