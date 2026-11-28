CREATE TYPE "public"."PointReason" AS ENUM('RUN', 'BIKE', 'STREAK', 'CHALLENGE');--> statement-breakpoint
CREATE TABLE "point_transactions" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"reason" "PointReason" NOT NULL,
	"points" integer NOT NULL,
	"source_id" text,
	"description" text NOT NULL,
	"earned_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_user_id_User_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "point_transactions_user_earned_index" ON "point_transactions" USING btree ("user_id","earned_at");--> statement-breakpoint
CREATE UNIQUE INDEX "point_transactions_source_unique" ON "point_transactions" USING btree ("user_id","reason","source_id");