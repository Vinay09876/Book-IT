DROP INDEX "shows_screen_start_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "shows_screen_start_uq" ON "shows" USING btree ("screen_id","starts_at") WHERE "shows"."status" = 'scheduled';