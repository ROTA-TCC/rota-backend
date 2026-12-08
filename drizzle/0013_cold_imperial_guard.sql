CREATE TYPE "public"."ProfileGender" AS ENUM('MASCULINO', 'FEMININO', 'OUTRO', 'PREFIRO_NAO_DIZER');--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "genero" "ProfileGender";