CREATE TABLE "google_deletions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"google_calendar_id" text NOT NULL,
	"google_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "google_id" text;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "google_primary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "google_read_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "google_sync_token" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "auto_decline" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "response" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "google_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "google_calendar_id" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "google_base" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "google_dirty" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "events_google_idx" ON "events" USING btree ("google_calendar_id","google_id");--> statement-breakpoint
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_google_id_unique" UNIQUE("google_id");