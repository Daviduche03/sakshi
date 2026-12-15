import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/**
 * SQLite schema (single-file DB; see core/db/client.ts). Column/table names
 * match the previous Postgres schema so generated migrations stay readable.
 * UUIDs are text generated in-process; timestamps are epoch-ms integers
 * mapped to Date by drizzle; money/ratio numerics are REAL (code wraps
 * reads in Number(...) either way).
 */

const uuid = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = (name: string) =>
  integer(name, { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date());

export const tokens = sqliteTable('tokens', {
  mint: text('mint').primaryKey(),
  symbol: text('symbol'),
  name: text('name'),
  poolAddress: text('pool_address').notNull(),
  poolCreatedAt: integer('pool_created_at', { mode: 'timestamp_ms' }),
  firstSeenAt: createdAt('first_seen_at'),
  raw: text('raw', { mode: 'json' }),
});

export const poolSnapshots = sqliteTable(
  'pool_snapshots',
  {
    id: uuid(),
    poolAddress: text('pool_address').notNull(),
    takenAt: createdAt('taken_at'),
    reserveUsd: real('reserve_usd'),
    priceUsd: real('price_usd'),
    volume24hUsd: real('volume_24h_usd'),
    buys24h: integer('buys_24h'),
    sells24h: integer('sells_24h'),
    // Exit-exposure inputs (add-on): composition needed for constant-product math
    baseTokenBalance: real('base_token_balance'),
    quoteTokenBalance: real('quote_token_balance'),
    quoteTokenPriceUsd: real('quote_token_price_usd'),
    dex: text('dex'),
    raw: text('raw', { mode: 'json' }),
  },
  (t) => [index('pool_snapshots_pool_time').on(t.poolAddress, t.takenAt)],
);

export const trades = sqliteTable(
  'trades',
  {
    id: text('id').primaryKey(), // CoinGecko trade id
    poolAddress: text('pool_address').notNull(),
    txHash: text('tx_hash').notNull(),
    wallet: text('wallet').notNull(),
    kind: text('kind').notNull(), // buy | sell
    volumeUsd: real('volume_usd'),
    blockTime: integer('block_time', { mode: 'timestamp_ms' }).notNull(),
    isAnomalous: integer('is_anomalous', { mode: 'boolean' }).default(false),
    raw: text('raw', { mode: 'json' }),
  },
  (t) => [
    index('trades_wallet').on(t.wallet),
    index('trades_pool_time').on(t.poolAddress, t.blockTime),
  ],
);

export const wallets = sqliteTable(
  'wallets',
  {
    address: text('address').primaryKey(),
    fundedBy: text('funded_by'),
    funderLabel: text('funder_label'),
    funderType: text('funder_type'),
    fundedAmountSol: real('funded_amount_sol'),
    fundedAt: integer('funded_at', { mode: 'timestamp_ms' }),
    fundingRaw: text('funding_raw', { mode: 'json' }),
  },
  (t) => [index('wallets_funded_by').on(t.fundedBy)],
);

export const walletActivity = sqliteTable(
  'wallet_activity',
  {
    id: uuid(),
    tokenMint: text('token_mint')
      .notNull()
      .references(() => tokens.mint, { onDelete: 'cascade' }),
    wallet: text('wallet').notNull(),
    role: text('role').notNull(), // early_buyer | top_holder | top_trader
    pctSupply: real('pct_supply'),
    realizedPnlUsd: real('realized_pnl_usd'),
    totalBuyUsd: real('total_buy_usd'),
    totalSellUsd: real('total_sell_usd'),
    observedAt: createdAt('observed_at'),
    raw: text('raw', { mode: 'json' }),
  },
  (t) => [index('wallet_activity_token').on(t.tokenMint)],
);

/**
 * Unified investigation file — the only entity. Everything is a case:
 * subject is a token (rug), a transaction (theft), or a wallet (actor);
 * tracing is the process run inside it, not a separate record type.
 */
export const cases = sqliteTable('cases', {
  id: uuid(),
  subjectType: text('subject_type').default('token').notNull(), // token | transaction | wallet
  subjectId: text('subject_id').notNull(), // mint | signature | wallet address
  kind: text('kind').default('rug').notNull(), // rug | theft | actor
  tokenMint: text('token_mint').references(() => tokens.mint, { onDelete: 'cascade' }),
  status: text('status', {
    enum: ['investigating', 'flagged', 'closed_no_pattern', 'failed', 'completed'],
  })
    .default('investigating')
    .notNull(),
  score: integer('score').default(0).notNull(),
  severityLabel: text('severity_label'),
  headline: text('headline'),
  summary: text('summary'),
  payload: text('payload', { mode: 'json' }), // type-specific detail (trace report / profile)
  embedding: text('embedding', { mode: 'json' }), // number[] semantic vector of case text
  explanations: text('explanations', { mode: 'json' }), // AI plain-English section explanations
  embeddingText: text('embedding_text'),
  openedBy: text('opened_by').default('agent').notNull(), // agent | user
  openedAt: createdAt('opened_at'),
  updatedAt: createdAt('updated_at'),
});

export const findings = sqliteTable('findings', {
  id: uuid(),
  caseId: text('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  kind: text('kind', { enum: ['observed', 'inferred'] }).notNull(),
  severity: text('severity', { enum: ['info', 'warning', 'critical'] }).notNull(),
  confidence: text('confidence').notNull(), // high | medium | low
  message: text('message').notNull(),
  inference: text('inference'),
  createdAt: createdAt('created_at'),
});

export const evidence = sqliteTable('evidence', {
  id: uuid(),
  findingId: text('finding_id')
    .notNull()
    .references(() => findings.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // trade | wallet | pool | trader | funding
  ref: text('ref').notNull(),
  url: text('url'),
  snapshot: text('snapshot', { mode: 'json' }),
  observedAt: createdAt('observed_at'),
});

/**
 * Web evidence gathered per case (Firecrawl search+scrape).
 * Raw response stored like every other provider; tier grades the source
 * (primary investigator / major reporting / social / general web).
 */
export const webEvidence = sqliteTable(
  'web_evidence',
  {
    id: uuid(),
    caseId: text('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    title: text('title'),
    tier: text('tier').notNull(), // primary | reporting | social | web
    query: text('query'),
    contentMarkdown: text('content_markdown'),
    raw: text('raw', { mode: 'json' }),
    fetchedAt: createdAt('fetched_at'),
  },
  (t) => [index('web_evidence_case').on(t.caseId)],
);

/**
 * Actor identities resolved per case. A name is stored ONLY when a web
 * source explicitly links it (reported, with sources + confidence);
 * otherwise the actor carries a purely descriptive label derived from
 * on-chain behavior. Never AI-invented identity.
 */
export const actorIdentities = sqliteTable(
  'actor_identities',
  {
    id: uuid(),
    caseId: text('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    wallet: text('wallet').notNull(),
    displayName: text('display_name'),
    labelKind: text('label_kind').notNull(), // reported | descriptive
    confidence: text('confidence').notNull(), // high | medium | low
    sources: text('sources', { mode: 'json' })
      .notNull()
      .$defaultFn(() => []),
    note: text('note'),
    explanation: text('explanation'),
    createdAt: createdAt('created_at'),
  },
  (t) => [index('actor_identities_case').on(t.caseId)],
);

export const agentToolCalls = sqliteTable('agent_tool_calls', {
  id: uuid(),
  caseId: text('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  tool: text('tool').notNull(),
  input: text('input', { mode: 'json' }),
  output: text('output', { mode: 'json' }),
  ms: integer('ms'),
  error: text('error'),
  createdAt: createdAt('created_at'),
});

/**
 * Operator accounts (password auth). Username is stored normalized to
 * lowercase so uniqueness is case-insensitive; password_hash holds the
 * modular scrypt string (see modules/auth/service.ts) — never plaintext.
 */
export const users = sqliteTable('users', {
  id: uuid(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt('created_at'),
});

/**
 * Opaque session tokens. Only sha256(token) is stored; the raw token lives
 * solely in the httpOnly cookie. Rows expire after 7 days (enforced on
 * validate) and are deleted on logout.
 */
export const sessions = sqliteTable(
  'sessions',
  {
    id: uuid(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    lastSeenAt: createdAt('last_seen_at'),
    createdAt: createdAt('created_at'),
  },
  (t) => [index('sessions_user').on(t.userId)],
);

/**
 * Per-user saved cases (bookmarks). Scoped by user_id so each operator's
 * Saved list is their own, synced across browsers/devices. Unique per
 * (user, case); deleting the user or the case cascades.
 */
export const savedCases = sqliteTable(
  'saved_cases',
  {
    id: uuid(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    caseId: text('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    createdAt: createdAt('created_at'),
  },
  (t) => [
    uniqueIndex('saved_cases_user_case').on(t.userId, t.caseId),
    index('saved_cases_user').on(t.userId),
  ],
);
