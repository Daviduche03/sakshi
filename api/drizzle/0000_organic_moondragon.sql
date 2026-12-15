CREATE TABLE `actor_identities` (
	`id` text PRIMARY KEY NOT NULL,
	`case_id` text NOT NULL,
	`wallet` text NOT NULL,
	`display_name` text,
	`label_kind` text NOT NULL,
	`confidence` text NOT NULL,
	`sources` text NOT NULL,
	`note` text,
	`explanation` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`case_id`) REFERENCES `cases`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `actor_identities_case` ON `actor_identities` (`case_id`);--> statement-breakpoint
CREATE TABLE `agent_tool_calls` (
	`id` text PRIMARY KEY NOT NULL,
	`case_id` text NOT NULL,
	`tool` text NOT NULL,
	`input` text,
	`output` text,
	`ms` integer,
	`error` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`case_id`) REFERENCES `cases`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `cases` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_type` text DEFAULT 'token' NOT NULL,
	`subject_id` text NOT NULL,
	`kind` text DEFAULT 'rug' NOT NULL,
	`token_mint` text,
	`status` text DEFAULT 'investigating' NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`severity_label` text,
	`headline` text,
	`summary` text,
	`payload` text,
	`embedding` text,
	`explanations` text,
	`embedding_text` text,
	`opened_by` text DEFAULT 'agent' NOT NULL,
	`opened_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`token_mint`) REFERENCES `tokens`(`mint`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`finding_id` text NOT NULL,
	`type` text NOT NULL,
	`ref` text NOT NULL,
	`url` text,
	`snapshot` text,
	`observed_at` integer NOT NULL,
	FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `findings` (
	`id` text PRIMARY KEY NOT NULL,
	`case_id` text NOT NULL,
	`code` text NOT NULL,
	`kind` text NOT NULL,
	`severity` text NOT NULL,
	`confidence` text NOT NULL,
	`message` text NOT NULL,
	`inference` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`case_id`) REFERENCES `cases`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `pool_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`pool_address` text NOT NULL,
	`taken_at` integer NOT NULL,
	`reserve_usd` real,
	`price_usd` real,
	`volume_24h_usd` real,
	`buys_24h` integer,
	`sells_24h` integer,
	`base_token_balance` real,
	`quote_token_balance` real,
	`quote_token_price_usd` real,
	`dex` text,
	`raw` text
);
--> statement-breakpoint
CREATE INDEX `pool_snapshots_pool_time` ON `pool_snapshots` (`pool_address`,`taken_at`);--> statement-breakpoint
CREATE TABLE `tokens` (
	`mint` text PRIMARY KEY NOT NULL,
	`symbol` text,
	`name` text,
	`pool_address` text NOT NULL,
	`pool_created_at` integer,
	`first_seen_at` integer NOT NULL,
	`raw` text
);
--> statement-breakpoint
CREATE TABLE `trades` (
	`id` text PRIMARY KEY NOT NULL,
	`pool_address` text NOT NULL,
	`tx_hash` text NOT NULL,
	`wallet` text NOT NULL,
	`kind` text NOT NULL,
	`volume_usd` real,
	`block_time` integer NOT NULL,
	`is_anomalous` integer DEFAULT false,
	`raw` text
);
--> statement-breakpoint
CREATE INDEX `trades_wallet` ON `trades` (`wallet`);--> statement-breakpoint
CREATE INDEX `trades_pool_time` ON `trades` (`pool_address`,`block_time`);--> statement-breakpoint
CREATE TABLE `wallet_activity` (
	`id` text PRIMARY KEY NOT NULL,
	`token_mint` text NOT NULL,
	`wallet` text NOT NULL,
	`role` text NOT NULL,
	`pct_supply` real,
	`realized_pnl_usd` real,
	`total_buy_usd` real,
	`total_sell_usd` real,
	`observed_at` integer NOT NULL,
	`raw` text,
	FOREIGN KEY (`token_mint`) REFERENCES `tokens`(`mint`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `wallet_activity_token` ON `wallet_activity` (`token_mint`);--> statement-breakpoint
CREATE TABLE `wallets` (
	`address` text PRIMARY KEY NOT NULL,
	`funded_by` text,
	`funder_label` text,
	`funder_type` text,
	`funded_amount_sol` real,
	`funded_at` integer,
	`funding_raw` text
);
--> statement-breakpoint
CREATE INDEX `wallets_funded_by` ON `wallets` (`funded_by`);--> statement-breakpoint
CREATE TABLE `web_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`case_id` text NOT NULL,
	`url` text NOT NULL,
	`title` text,
	`tier` text NOT NULL,
	`query` text,
	`content_markdown` text,
	`raw` text,
	`fetched_at` integer NOT NULL,
	FOREIGN KEY (`case_id`) REFERENCES `cases`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `web_evidence_case` ON `web_evidence` (`case_id`);