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
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const findingKind = pgEnum('finding_kind', ['observed', 'inferred']);
export const severity = pgEnum('severity', ['info', 'warning', 'critical']);
export const caseStatus = pgEnum('case_status', [
  'investigating',
  'flagged',
  'closed_no_pattern',
  'failed',
  'completed',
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

/**
 * Unified investigation file — the only entity. Everything is a case:
 * subject is a token (rug), a transaction (theft), or a wallet (actor);
 * tracing is the process run inside it, not a separate record type.
 */
export const cases = pgTable('cases', {
  id: uuid('id').defaultRandom().primaryKey(),
  subjectType: text('subject_type').default('token').notNull(), // token | transaction | wallet
  subjectId: text('subject_id').notNull(), // mint | signature | wallet address
  kind: text('kind').default('rug').notNull(), // rug | theft | actor
  tokenMint: text('token_mint').references(() => tokens.mint, { onDelete: 'cascade' }),
  status: caseStatus('status').default('investigating').notNull(),
  score: integer('score').default(0).notNull(),
  severityLabel: text('severity_label'),
  headline: text('headline'),
  summary: text('summary'),
  payload: jsonb('payload'), // type-specific detail (trace report / profile)
  embedding: jsonb('embedding'), // number[] semantic vector of case text
  explanations: jsonb('explanations'), // AI plain-English section explanations
  embeddingText: text('embedding_text'),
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

/**
 * Web evidence gathered per case (Firecrawl search+scrape).
 * Raw response stored like every other provider; tier grades the source
 * (primary investigator / major reporting / social / general web).
 */
export const webEvidence = pgTable(
  'web_evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    title: text('title'),
    tier: text('tier').notNull(), // primary | reporting | social | web
    query: text('query'),
    contentMarkdown: text('content_markdown'),
    raw: jsonb('raw'),
    fetchedAt: timestamp('fetched_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index('web_evidence_case').on(t.caseId)],
);

/**
 * Actor identities resolved per case. A name is stored ONLY when a web
 * source explicitly links it (reported, with sources + confidence);
 * otherwise the actor carries a purely descriptive label derived from
 * on-chain behavior. Never AI-invented identity.
 */
export const actorIdentities = pgTable(
  'actor_identities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    wallet: text('wallet').notNull(),
    displayName: text('display_name'),
    labelKind: text('label_kind').notNull(), // reported | descriptive
    confidence: text('confidence').notNull(), // high | medium | low
    sources: jsonb('sources').notNull().default([]),
    note: text('note'),
    explanation: text('explanation'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index('actor_identities_case').on(t.caseId)],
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

/**
 * Operator accounts (password auth). Username is stored normalized to
 * lowercase so uniqueness is case-insensitive; password_hash holds the
 * modular scrypt string (see modules/auth/service.ts) — never plaintext.
 */
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Opaque session tokens. Only sha256(token) is stored; the raw token lives
 * solely in the httpOnly cookie. Rows expire after 7 days (enforced on
 * validate) and are deleted on logout. Hosted on Neon (DATABASE_URL).
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('sessions_user').on(t.userId)],
);

/**
 * Per-user saved cases (bookmarks). Scoped by user_id so each operator's
 * Saved list is their own, synced across browsers/devices. Unique per
 * (user, case); deleting the user or the case cascades.
 */
export const savedCases = pgTable(
  'saved_cases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('saved_cases_user_case').on(t.userId, t.caseId),
    index('saved_cases_user').on(t.userId),
  ],
);
