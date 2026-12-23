CREATE TABLE "app_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"message" text NOT NULL,
	"detail" text,
	"alerted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "app_errors_key_idx" ON "app_errors" USING btree ("key","created_at");--> statement-breakpoint
CREATE INDEX "app_errors_unsent_idx" ON "app_errors" USING btree ("alerted_at");