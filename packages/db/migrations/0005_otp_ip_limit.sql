ALTER TABLE "email_otps" ADD COLUMN "ip_hash" text;--> statement-breakpoint
CREATE INDEX "email_otps_ip_idx" ON "email_otps" USING btree ("ip_hash","created_at");