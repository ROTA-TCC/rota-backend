CREATE TABLE "club_challenges" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"club_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"target_km" double precision NOT NULL,
	"starts_at" timestamp,
	"ends_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "club_challenges" ADD CONSTRAINT "club_challenges_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "club_challenges_club_index" ON "club_challenges" USING btree ("club_id");--> statement-breakpoint
-- Migra o desafio único legado para a nova tabela de múltiplos desafios.
INSERT INTO "club_challenges" ("club_id", "title", "description", "target_km", "starts_at", "ends_at")
SELECT "id", COALESCE(NULLIF("challenge_title", ''), 'Desafio coletivo'), "challenge_description", "challenge_target_km", "challenge_starts_at", "challenge_ends_at"
FROM "clubs"
WHERE "challenge_target_km" IS NOT NULL;--> statement-breakpoint
