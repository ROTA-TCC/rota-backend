ALTER TABLE "runs" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "location_name" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "location_image_url" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "average_heart_rate" integer;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "average_cadence" integer;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "elevation_gain" double precision;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "notes" text;