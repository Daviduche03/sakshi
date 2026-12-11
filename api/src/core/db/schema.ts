import {
  pgTable,
  pgEnum,
  text,
  uuid,
  timestamp,
  numeric,
  integer,
  jsonb,
  boolean,
  index,
} from 'drizzle-orm/pg-core';

export const findingKind = pgEnum('finding_kind', ['observed', 'inferred']);
export const severity = pgEnum('severity', ['info', 'warning', 'critical']);
export const caseStatus = pgEnum('case_status', [
  'investigating',
  'flagged',
  'closed_no_pattern',
  'failed',
]);

export const tokens = pgTable('tokens', {
  mint: text('mint').primaryKey(),
  symbol: text('symbol'),
  name: text('name'),
  poolAddress: text('pool_address').notNull(),
  poolCreatedAt: timestamp('pool_created_at', { withTimezone: true }),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  raw: jsonb('raw'),
});

export const poolSnapshots = pgTable(
  'pool_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    poolAddress: text('pool_address').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    reserveUsd: numeric('reserve_usd'),
    priceUsd: numeric('price_usd'),
    volume24hUsd: numeric('volume_24h_usd'),
    buys24h: integer('buys_24h'),
    sells24h: integer('sells_24h'),
    // Exit-exposure inputs (add-on): composition needed for constant-product math
    baseTokenBalance: numeric('base_token_balance'),
    quoteTokenBalance: numeric('quote_token_balance'),
    quoteTokenPriceUsd: numeric('quote_token_price_usd'),
    dex: text('dex'),
    raw: jsonb('raw'),
  },
  (t) => [index('pool_snapshots_pool_time').on(t.poolAddress, t.takenAt)],
);

export const trades = pgTable(
  'trades',
  {
    id: text('id').primaryKey(), // CoinGecko trade id
    poolAddress: text('pool_address').notNull(),
    txHash: text('tx_hash').notNull(),
    wallet: text('wallet').notNull(),
    kind: text('kind').notNull(), // buy | sell
    volumeUsd: numeric('volume_usd'),
    blockTime: timestamp('block_time', { withTimezone: true }).notNull(),
    isAnomalous: boolean('is_anomalous').default(false),
    raw: jsonb('raw'),
  },
  (t) => [
    index('trades_wallet').on(t.wallet),
    index('trades_pool_time').on(t.poolAddress, t.blockTime),
  ],
);

export const wallets = pgTable(
  'wallets',
  {
    address: text('address').primaryKey(),
    fundedBy: text('funded_by'),
    funderLabel: text('funder_label'),
    funderType: text('funder_type'),
    fundedAmountSol: numeric('funded_amount_sol'),
    fundedAt: timestamp('funded_at', { withTimezone: true }),
    fundingRaw: jsonb('funding_raw'),
  },
  (t) => [index('wallets_funded_by').on(t.fundedBy)],
);

export const walletActivity = pgTable(
  'wallet_activity',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tokenMint: text('token_mint')
      .notNull()
      .references(() => tokens.mint, { onDelete: 'cascade' }),
    wallet: text('wallet').notNull(),
    role: text('role').notNull(), // early_buyer | top_holder | top_trader
    pctSupply: numeric('pct_supply'),
    realizedPnlUsd: numeric('realized_pnl_usd'),
    totalBuyUsd: numeric('total_buy_usd'),
    totalSellUsd: numeric('total_sell_usd'),
    observedAt: timestamp('observed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    raw: jsonb('raw'),
  },
  (t) => [index('wallet_activity_token').on(t.tokenMint)],
);

export const cases = pgTable('cases', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenMint: text('token_mint')
    .notNull()
    .references(() => tokens.mint, { onDelete: 'cascade' }),
  status: caseStatus('status').default('investigating').notNull(),
  score: integer('score').default(0).notNull(),
  headline: text('headline'),
  summary: text('summary'),
  openedBy: text('opened_by').default('agent').notNull(), // agent | user
  openedAt: timestamp('opened_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const findings = pgTable('findings', {
  id: uuid('id').defaultRandom().primaryKey(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  kind: findingKind('kind').notNull(),
  severity: severity('severity').notNull(),
  confidence: text('confidence').notNull(), // high | medium | low
  message: text('message').notNull(),
  inference: text('inference'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const evidence = pgTable('evidence', {
  id: uuid('id').defaultRandom().primaryKey(),
  findingId: uuid('finding_id')
    .notNull()
    .references(() => findings.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // trade | wallet | pool | trader | funding
  ref: text('ref').notNull(),
  url: text('url'),
  snapshot: jsonb('snapshot'),
  observedAt: timestamp('observed_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const traceRuns = pgTable(
  'trace_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(), // transaction | wallet
    input: text('input').notNull(), // signature or wallet address
    title: text('title'),
    report: jsonb('report').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index('trace_runs_created').on(t.createdAt)],
);

export const agentToolCalls = pgTable('agent_tool_calls', {
  id: uuid('id').defaultRandom().primaryKey(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  tool: text('tool').notNull(),
  input: jsonb('input'),
  output: jsonb('output'),
  ms: integer('ms'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});
