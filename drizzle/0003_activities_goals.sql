CREATE TYPE "public"."ActivityType" AS ENUM('RUN', 'BIKE');--> statement-breakpoint
CREATE TYPE "public"."GoalPeriod" AS ENUM('WEEK', 'MONTH');--> statement-breakpoint
CREATE TYPE "public"."GoalScope" AS ENUM('ALL', 'RUN', 'BIKE');--> statement-breakpoint
CREATE TABLE "goals" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"scope" "GoalScope" DEFAULT 'ALL' NOT NULL,
	"period" "GoalPeriod" DEFAULT 'MONTH' NOT NULL,
	"target_workouts" integer NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "type" "ActivityType" DEFAULT 'RUN' NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_User_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;