DO $$ BEGIN
 CREATE TYPE "public"."StoryMediaType" AS ENUM('IMAGE', 'VIDEO');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE "stories" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"image_url" text NOT NULL,
	"media_type" "StoryMediaType" DEFAULT 'IMAGE' NOT NULL,
	"caption" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "story_views" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" text NOT NULL,
	"viewer_id" text NOT NULL,
	"viewed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_user_id_User_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "story_views" ADD CONSTRAINT "story_views_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "story_views" ADD CONSTRAINT "story_views_viewer_id_User_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stories_user_created_index" ON "stories" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "stories_expires_at_index" ON "stories" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "story_views_story_viewer_unique" ON "story_views" USING btree ("story_id","viewer_id");--> statement-breakpoint
CREATE INDEX "story_views_viewer_index" ON "story_views" USING btree ("viewer_id");
