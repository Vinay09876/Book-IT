CREATE TYPE "public"."booking_channel" AS ENUM('online', 'counter');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('pending', 'confirmed', 'expired', 'failed', 'cancelled', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."certificate" AS ENUM('U', 'UA', 'UA7+', 'UA13+', 'UA16+', 'A', 'S');--> statement-breakpoint
CREATE TYPE "public"."movie_status" AS ENUM('draft', 'coming_soon', 'now_showing', 'archived');--> statement-breakpoint
CREATE TYPE "public"."show_format" AS ENUM('2D', '3D', 'IMAX 2D', 'IMAX 3D', '4DX');--> statement-breakpoint
CREATE TYPE "public"."show_status" AS ENUM('scheduled', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."theatre_member_role" AS ENUM('owner', 'staff');--> statement-breakpoint
CREATE TYPE "public"."theatre_status" AS ENUM('pending', 'active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('customer', 'partner', 'admin');--> statement-breakpoint
CREATE TABLE "booked_seats" (
	"show_id" uuid NOT NULL,
	"seat_id" text NOT NULL,
	"booking_id" uuid NOT NULL,
	"seat_type" text NOT NULL,
	"price_paise" integer NOT NULL,
	CONSTRAINT "booked_seats_show_id_seat_id_pk" PRIMARY KEY("show_id","seat_id")
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"show_id" uuid NOT NULL,
	"seat_ids" text[] NOT NULL,
	"status" "booking_status" DEFAULT 'pending' NOT NULL,
	"channel" "booking_channel" DEFAULT 'online' NOT NULL,
	"ticket_amount_paise" integer NOT NULL,
	"convenience_fee_paise" integer DEFAULT 0 NOT NULL,
	"total_paise" integer NOT NULL,
	"hold_id" text,
	"hold_expires_at" timestamp with time zone,
	"payment_provider" text,
	"payment_order_id" text,
	"payment_id" text,
	"ticket_code" text,
	"sold_by_user_id" uuid,
	"customer_name" text,
	"customer_phone" text,
	"customer_email" text,
	"confirmed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"checked_in_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_total_ck" CHECK ("bookings"."total_paise" = "bookings"."ticket_amount_paise" + "bookings"."convenience_fee_paise")
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"state" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "email_otps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"synopsis" text,
	"duration_min" integer NOT NULL,
	"languages" text[] NOT NULL,
	"genres" text[] DEFAULT '{}'::text[] NOT NULL,
	"cast" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"certificate" "certificate",
	"release_date" date,
	"poster_url" text,
	"backdrop_url" text,
	"trailer_url" text,
	"tmdb_id" integer,
	"status" "movie_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movies_slug_unique" UNIQUE("slug"),
	CONSTRAINT "movies_tmdbId_unique" UNIQUE("tmdb_id")
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_events_eventId_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "screens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"theatre_id" uuid NOT NULL,
	"name" text NOT NULL,
	"layout" jsonb NOT NULL,
	"capacity" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movie_id" uuid NOT NULL,
	"screen_id" uuid NOT NULL,
	"theatre_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"language" text NOT NULL,
	"format" "show_format" DEFAULT '2D' NOT NULL,
	"prices" jsonb NOT NULL,
	"status" "show_status" DEFAULT 'scheduled' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shows_time_order_ck" CHECK ("shows"."ends_at" > "shows"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "theatre_members" (
	"theatre_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "theatre_member_role" DEFAULT 'staff' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "theatre_members_theatre_id_user_id_pk" PRIMARY KEY("theatre_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "theatres" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"city_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"address" text NOT NULL,
	"pincode" text,
	"latitude" text,
	"longitude" text,
	"phone" text,
	"gstin" text,
	"amenities" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "theatre_status" DEFAULT 'pending' NOT NULL,
	"convenience_fee_paise" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "theatres_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"name" text,
	"phone" text,
	"avatar_url" text,
	"role" "user_role" DEFAULT 'customer' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booked_seats" ADD CONSTRAINT "booked_seats_show_id_shows_id_fk" FOREIGN KEY ("show_id") REFERENCES "public"."shows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booked_seats" ADD CONSTRAINT "booked_seats_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_show_id_shows_id_fk" FOREIGN KEY ("show_id") REFERENCES "public"."shows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_sold_by_user_id_users_id_fk" FOREIGN KEY ("sold_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screens" ADD CONSTRAINT "screens_theatre_id_theatres_id_fk" FOREIGN KEY ("theatre_id") REFERENCES "public"."theatres"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shows" ADD CONSTRAINT "shows_movie_id_movies_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shows" ADD CONSTRAINT "shows_screen_id_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."screens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shows" ADD CONSTRAINT "shows_theatre_id_theatres_id_fk" FOREIGN KEY ("theatre_id") REFERENCES "public"."theatres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "theatre_members" ADD CONSTRAINT "theatre_members_theatre_id_theatres_id_fk" FOREIGN KEY ("theatre_id") REFERENCES "public"."theatres"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "theatre_members" ADD CONSTRAINT "theatre_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "theatres" ADD CONSTRAINT "theatres_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booked_seats_booking_idx" ON "booked_seats" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "bookings_user_idx" ON "bookings" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "bookings_show_idx" ON "bookings" USING btree ("show_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_ticket_code_uq" ON "bookings" USING btree ("ticket_code");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_payment_order_uq" ON "bookings" USING btree ("payment_order_id");--> statement-breakpoint
CREATE INDEX "email_otps_email_idx" ON "email_otps" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "movies_status_idx" ON "movies" USING btree ("status","release_date");--> statement-breakpoint
CREATE UNIQUE INDEX "screens_theatre_name_uq" ON "screens" USING btree ("theatre_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_uq" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "shows_movie_time_idx" ON "shows" USING btree ("movie_id","starts_at");--> statement-breakpoint
CREATE INDEX "shows_theatre_time_idx" ON "shows" USING btree ("theatre_id","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "shows_screen_start_uq" ON "shows" USING btree ("screen_id","starts_at");--> statement-breakpoint
CREATE INDEX "theatre_members_user_idx" ON "theatre_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "theatres_city_idx" ON "theatres" USING btree ("city_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree (lower("email"));