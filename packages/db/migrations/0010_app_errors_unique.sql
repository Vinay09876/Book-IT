DROP INDEX "app_errors_unsent_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "app_errors_unsent_key_uq" ON "app_errors" USING btree ("key") WHERE "app_errors"."alerted_at" is null;