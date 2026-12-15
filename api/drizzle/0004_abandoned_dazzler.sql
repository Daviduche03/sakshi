CREATE TABLE "web_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"url" text NOT NULL,
	"title" text,
	"tier" text NOT NULL,
	"query" text,
	"content_markdown" text,
	"raw" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "web_evidence" ADD CONSTRAINT "web_evidence_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "web_evidence_case" ON "web_evidence" USING btree ("case_id");