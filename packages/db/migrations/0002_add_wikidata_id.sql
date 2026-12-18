ALTER TABLE "movies" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "movies" ADD CONSTRAINT "movies_wikidataId_unique" UNIQUE("wikidata_id");