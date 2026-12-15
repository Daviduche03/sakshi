CREATE TABLE "actor_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"wallet" text NOT NULL,
	"display_name" text,
	"label_kind" text NOT NULL,
	"confidence" text NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "actor_identities" ADD CONSTRAINT "actor_identities_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actor_identities_case" ON "actor_identities" USING btree ("case_id");