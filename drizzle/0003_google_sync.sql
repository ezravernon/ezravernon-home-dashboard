CREATE TABLE IF NOT EXISTS "google_deletions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"google_calendar_id" text NOT NULL,
	"google_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN IF NOT EXISTS "google_id" text;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN IF NOT EXISTS "google_primary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN IF NOT EXISTS "google_read_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN IF NOT EXISTS "google_sync_token" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "auto_decline" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "response" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "google_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "google_calendar_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "google_base" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "google_dirty" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "calendars_google_idx" ON "calendars" USING btree ("google_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "events_google_idx" ON "events" USING btree ("google_calendar_id","google_id");