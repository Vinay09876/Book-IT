CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"theatre_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"amount_paise" integer NOT NULL,
	"tickets" integer NOT NULL,
	"reference" text,
	"account_last4" text,
	"paid_by_user_id" uuid,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "theatres" ADD COLUMN "payout_account_name" text;--> statement-breakpoint
ALTER TABLE "theatres" ADD COLUMN "payout_account_number" text;--> statement-breakpoint
ALTER TABLE "theatres" ADD COLUMN "payout_ifsc" text;--> statement-breakpoint
ALTER TABLE "theatres" ADD COLUMN "payout_details_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_theatre_id_theatres_id_fk" FOREIGN KEY ("theatre_id") REFERENCES "public"."theatres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_paid_by_user_id_users_id_fk" FOREIGN KEY ("paid_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payouts_theatre_week_uq" ON "payouts" USING btree ("theatre_id","week_start");