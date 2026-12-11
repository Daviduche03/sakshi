CREATE TYPE "public"."case_status" AS ENUM('investigating', 'flagged', 'closed_no_pattern', 'failed');--> statement-breakpoint
CREATE TYPE "public"."finding_kind" AS ENUM('observed', 'inferred');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('info', 'warning', 'critical');--> statement-breakpoint
CREATE TABLE "agent_tool_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_mint" text NOT NULL,
	"status" "case_status" DEFAULT 'investigating' NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"headline" text,
	"summary" text,
	"opened_by" text DEFAULT 'agent' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"finding_id" uuid NOT NULL,
	"type" text NOT NULL,
	"ref" text NOT NULL,
	"url" text,
	"snapshot" jsonb,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"code" text NOT NULL,
	"kind" "finding_kind" NOT NULL,
	"severity" "severity" NOT NULL,
	"confidence" text NOT NULL,
	"message" text NOT NULL,
	"inference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pool_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pool_address" text NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reserve_usd" numeric,
	"price_usd" numeric,
	"volume_24h_usd" numeric,
	"buys_24h" integer,
	"sells_24h" integer,
	"base_token_balance" numeric,
	"quote_token_balance" numeric,
	"quote_token_price_usd" numeric,
	"dex" text,
	"raw" jsonb
);
--> statement-breakpoint
CREATE TABLE "tokens" (
	"mint" text PRIMARY KEY NOT NULL,
	"symbol" text,
	"name" text,
	"pool_address" text NOT NULL,
	"pool_created_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"raw" jsonb
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" text PRIMARY KEY NOT NULL,
	"pool_address" text NOT NULL,
	"tx_hash" text NOT NULL,
	"wallet" text NOT NULL,
	"kind" text NOT NULL,
	"volume_usd" numeric,
	"block_time" timestamp with time zone NOT NULL,
	"is_anomalous" boolean DEFAULT false,
	"raw" jsonb
);
--> statement-breakpoint
CREATE TABLE "wallet_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_mint" text NOT NULL,
	"wallet" text NOT NULL,
	"role" text NOT NULL,
	"pct_supply" numeric,
	"realized_pnl_usd" numeric,
	"total_buy_usd" numeric,
	"total_sell_usd" numeric,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"raw" jsonb
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"address" text PRIMARY KEY NOT NULL,
	"funded_by" text,
	"funder_label" text,
	"funder_type" text,
	"funded_amount_sol" numeric,
	"funded_at" timestamp with time zone,
	"funding_raw" jsonb
);
--> statement-breakpoint
ALTER TABLE "agent_tool_calls" ADD CONSTRAINT "agent_tool_calls_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_token_mint_tokens_mint_fk" FOREIGN KEY ("token_mint") REFERENCES "public"."tokens"("mint") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_finding_id_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "public"."findings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_activity" ADD CONSTRAINT "wallet_activity_token_mint_tokens_mint_fk" FOREIGN KEY ("token_mint") REFERENCES "public"."tokens"("mint") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pool_snapshots_pool_time" ON "pool_snapshots" USING btree ("pool_address","taken_at");--> statement-breakpoint
CREATE INDEX "trades_wallet" ON "trades" USING btree ("wallet");--> statement-breakpoint
CREATE INDEX "trades_pool_time" ON "trades" USING btree ("pool_address","block_time");--> statement-breakpoint
CREATE INDEX "wallet_activity_token" ON "wallet_activity" USING btree ("token_mint");--> statement-breakpoint
CREATE INDEX "wallets_funded_by" ON "wallets" USING btree ("funded_by");