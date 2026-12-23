ALTER TABLE "bookings" ADD COLUMN "prices_paid" jsonb;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "counter_payment_method" text;--> statement-breakpoint
ALTER TABLE "shows" ADD COLUMN "demand_pricing" jsonb;