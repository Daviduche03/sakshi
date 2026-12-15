ALTER TYPE "public"."case_status" ADD VALUE 'completed';--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "token_mint" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "subject_type" text DEFAULT 'token' NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "subject_id" text;--> statement-breakpoint
UPDATE "cases" SET "subject_id" = "token_mint" WHERE "subject_id" IS NULL;--> statement-breakpoint
ALTER TABLE "cases" ALTER COLUMN "subject_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "kind" text DEFAULT 'rug' NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "severity_label" text;--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "payload" jsonb;