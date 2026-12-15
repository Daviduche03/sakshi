<img src="assets/icon.svg" width="64" height="64" alt="">

# sakshi

An autonomous Solana investigation agent with one unified case file:

- **Rug mode** — watches new Solana pools on CoinGecko, opens a case when a token
  shows rug-style patterns, and builds a file where **every claim links to evidence**.
- **Transaction & wallet tracing** — paste any suspicious transaction or wallet: sakshi reconstructs who
  gained/lost, follows the money forward hop by hop, and profiles wallets against
  every case it has linked before (cross-case actor memory).

Nobody has to start the rug investigation. For hacks, you start it with one signature
(or just type a description — see *Semantic intake* below).

> Founding rule: everything the agent discovers becomes a structured, traceable record.
> Each finding is tagged *observed* (a fact on-chain) or *inferred* (a hypothesis).
> The product never names or accuses a person — findings describe wallets and
> transactions, and are automated evidence-linked observations that need human review.

Built for the Superteam × CoinGecko Long Tail hackathon, **AI Agents track**.

## How it works

1. **Watch** — every 5 minutes, fetch newest Solana pools
   (`/onchain/networks/solana/new_pools`). Skip pools already seen or below $5,000
   reserve; save a snapshot of each.
2. **Triage (no model)** — cheap score from reserve, buyers/sellers, volume, price
   change. Investigate only the top few newly-seen tokens per cycle.
3. **Collect (CoinGecko, live)** — pool trades (cursor pagination), top holders,
   top traders, minute OHLCV for the token's main pool. Raw responses are stored
   beside every normalized row.
4. **Compute** — early buyers (bought within 10s of pool creation), concentration,
   PnL leaders.
5. **Trace funding** — up to 10 wallets, one hop, via **Solana RPC fallback**
   (`getSignaturesForAddress` → oldest tx → first inbound SOL transfer). Cached
   permanently. Helius `/funded-by` is paid-plan only, hence the fallback.
6. **Cluster + signals** — code groups wallets by immediate funder and runs 12
   deterministic rules: `EARLY_BUNDLE`, `SHARED_FUNDER`, `FRESH_FUNDED`,
   `CONCENTRATION`, `COORDINATED_EXIT`, `LIQUIDITY_DRAIN`, `PNL_SKEW`,
   `PROFIT_CONCENTRATION`, `SINGLE_WHALE_EXIT`, `SLOW_DRIP_EXIT`, `FANOUT_FUNDER`,
   and `WASH_PATTERN` (round-trip fleets + distributed wash + concentrated share).
   Score = sum of weights capped at 100; a case is `flagged` at ≥ 40.
   Thresholds were recalibrated against 15+ documented rugs — see
   [docs/rug-case-studies.md](docs/rug-case-studies.md), incl. the live run (§12).
7. **Record** — `recordFinding` refuses any finding with **zero evidence rows**.
   Observed and inferred text are stored as separate, labelled findings.
8. **Re-check** — flagged cases are re-investigated each watcher cycle, which is
   how liquidity drains and coordinated exits are caught as they happen.

Investigations are **async**: `POST /api/cases` returns `202` immediately and the
case fills in live over SSE (`GET /api/cases/:id/stream`). A snapshot of prices,
candles and exit exposure is persisted at close, so a case page never silently
changes after the fact.

**Agent loop (optional, `AI_AGENT_LOOP=1`)** — instead of a fixed pipeline, a
model drives the same tools (`getToken`, `getPoolTrades`, `getTopHolders`,
`getTopTraders`, `getWalletFunding`, `runSignals`, `recordFinding`, …) under hard
budgets: ≤15 tool calls, ≤10 wallets traced, evidence required for every finding,
verdict must match the computed score, and signals are auto re-run before close if
funding traces landed after them. Any failure before the first finding falls back
to the deterministic pipeline. Every tool call is logged and shown on the case page.

**AI layer** — the model only *explains* what deterministic code found: per-tab
plain-English explanations (verdict, findings, holders, traders, graph, exit,
trades, actors), case headline/summary, trace narrative, and actor identity
candidates. All output is shape-validated and grounded in the digest the code
built; identity names appear only when a web source explicitly links them
(attributed + confidence), never invented. Any failure falls back to templates,
and with no key set everything still runs deterministically. Provider: any
OpenAI-compatible chat endpoint — Meta Model API by default
(`https://api.meta.ai/v1`, model `muse-ember-1.1`, key `MODEL_API_KEY`/`AI_API_KEY`),
OpenCode Zen free variant supported via `AI_BASE_URL`/`AI_MODEL`.

**Transaction & wallet tracing** (`api/src/modules/tracer/`, see [docs/tracing.md](docs/tracing.md)):
paste a transaction signature → balance-delta reconstruction (who gained/lost SOL
and tokens, top extractor, token movers by owner) → follow each top extractor's
next value-sending transactions forward. Paste a wallet → profile (first funder,
balances, DB-linked wallets and cases). Movements are reported as observed facts;
intent (hack vs legitimate withdrawal) is never asserted — identical shapes occur
in both. A trace is a process inside a case, not a separate entity: it lands in
the same unified `cases` table as rug investigations.

**Semantic intake** — free text ("the wallet that drained the pool") is
resolved against past cases by Gemini embeddings (`gemini-embedding-001`, 768-dim
truncated + renormalized, cosine search in app code, threshold 0.50 — calibrated
live), then exact text match, then validated web resolution. Unvalidated ids are
never grabbed by regex alone.

**Web intelligence** (`api/src/modules/webintel/`) — Firecrawl search + scrape
gathers reported coverage per case (news, investigator threads; source-tiered
primary/reporting/social/web, stored raw in `web_evidence`).

Split of trust: **code counts and matches; the model only orchestrates tools and
narrates.** Budgets: ≤15 tool calls per run, ≤10 wallets traced, one funding hop,
3 retries per CoinGecko call.

### Known limitations (stated on the case pages too)

- Funding shows the **immediate** funder, not an ultimate owner — a shared funder
  is not proof of shared control. Funders that funded ≥15 wallets in our DB, or
  labelled exchange/shared-service funders, are excluded from `SHARED_FUNDER`.
- Top holders/traders are Beta. On the current CoinGecko key, `holders=max`
  returned only **10** holders, so concentration is a lower bound.
- Trades on lower plans return the last 300/24h; Analyst cursor pagination was
  verified live (904 trades ingested for one case), but very active pools may
  still miss their earliest trades — `EARLY_BUNDLE` evidence shows exactly which
  trades support it.
- Entry points above the token's top pool; exit exposure covers constant-product
  pools only, otherwise it reports "not modelled" instead of guessing.
- Top-holders `address` **verified live (Dec 2026)**: owner wallets
  (System-Program accounts), with pool accounts labelled `LP` — all known pools
  and `LP`-labelled rows are excluded from concentration, the graph and the
  holders tab.
- Funding resolution is weakest on aged/heavy wallets: histories over ~6,000
  signatures report funder *unknown* (never a guessed later transfer), and public
  RPC rate limits (429) are recorded per wallet and retried next run. A private
  RPC URL improves coverage; fresh watcher pools are the easy case.
- Chat without an AI key falls back to deterministic summaries built from stored
  case evidence (no model call is made); on Vercel, chat streams and background
  investigations can also be affected by serverless freezing (see *Run it*).

## The app

Pages are real routes — sidebar items are pages, and the browser Back button
works:

- **Overview** (`/`) — universal input (paste a mint, wallet, signature, or type a
  description in words), recent cases, and live counts.
- **Cases** (`/cases`) — unified feed of rug / theft / actor cases with search and score/
  status filters.
- **Case detail** (`/cases/:id`, active tab in `?tab=`) — token strip, live
  candlestick chart, then tabs:
  **Findings** (one card per signal: what we saw / what it suggests / plain-words
  explanation / evidence), **Holders** (ownership bar + table with funder column),
  **Traders** (PnL table + profit-concentration summary), **Graph** (vertical
  funding tree: shared funder on top, its wallets hanging below), **Actors**
  (wallets grouped as funding sources / holders / traders), **Exit** (what a sale
  of each size would actually return), **Trades**, and **Trace** (live agent
  tool-call log over SSE). Wallets appear as avatars + short addresses (real names only when a web source reports them, attributed) with
  explanation tooltips and explorer links — raw addresses are never the primary
  label.
- **Actors** (`/actors`) — cross-case actor index: every wallet identified across
  all cases, shown once with every case it touches.
- **Watcher** (`/watcher`) — service status (CoinGecko/AI/database/Firecrawl
  health and case counts) plus a button to run one watcher cycle manually.
- **Saved** (`/saved`) — cases bookmarked from the Cases list, stored in the
  per-user bookmarks stored server-side (`saved_cases` table), synced across devices.
- **Chat panel** — right-side panel (design preserved). It streams answers
  token-by-token over SSE (`POST /api/chat`), shows the agent's reasoning/tool
  steps live above each answer, and renders generative UI widgets inline: case
  card, token candlestick chart, price-changes strip, actor card, findings list,
  holders table, and exit ladder. Action chips act client-side — open the case
  page, switch the case tab, or navigate to a page. Answers are grounded only in
  stored case evidence; reasoning entries reflect steps that actually ran.

Every screen showing CoinGecko-derived values carries **“Data by Coingecko API”**.

## Stack

Monorepo (npm workspaces):

| App | What |
|---|---|
| `api` | Express + TypeScript API, watcher, agent runtime, Drizzle/SQLite (better-sqlite3) |
| `frontend` | Vite 7 + React 19, Tailwind CSS v4 (`@tailwindcss/vite`) + shadcn/ui (`radix-nova`, `@/components/ui`), Zustand store, lightweight-charts candlestick chart, custom vertical funding-tree graph |

Layout mirrors the Runmesh TS apps: `api/src/main.ts` (entry/shutdown) +
`app.ts` + `routes.ts`, shared `api/src/core/{config,log,db,http}`, and domain
modules under `api/src/modules/<name>/` (`cases`, `agent`, `providers`,
`watcher`, `tracer`, `actors`, `webintel`, `embeddings`, `system`). Frontend
lives in `frontend/src/{App.tsx, components/, lib/}`. Standalone scripts in
`api/scripts/`.

SQLite (single file, `SQLITE_PATH`, default `api/data/sakshi.db`) is the only
store; migrations auto-apply on boot. The wallet graph is a query grouped by
`funded_by`. Raw CoinGecko/RPC responses are stored beside every normalized record.

Data model: `tokens`, `pool_snapshots`, `trades`, `wallets`, `wallet_activity`,
`cases`, `findings`, `evidence`, `web_evidence`, `actor_identities`,
`agent_tool_calls` — see `api/src/core/db/schema.ts` (migrations in `api/drizzle/`).
The `cases` table is unified: `subjectType` (token | transaction | wallet),
`kind` (rug | theft | actor), status, score/severity, stored snapshot payload,
embedding, and per-tab AI explanations.

## Run it

```bash
cp .env.example .env        # then fill in keys (see below)
npm install                  # root workspaces (or per-app --prefix)
npm --prefix api run db:migrate   # optional: boot also auto-migrates
npm --prefix api run dev     # API on :3001 (SQLite file created automatically)
npm --prefix frontend run dev     # web on :5174 (proxies /api → :3001)
```

Hosted path (backend container; SQLite file on a named volume, migrations auto-run on boot):

```bash
docker compose up -d --build   # api on :3001, data in the sakshi-data volume (keys from root .env)
```

Deploy on Vercel (services mode, see [vercel.json](vercel.json)): `sakshi-api`
(Express, entrypoint `api/index.ts`) is public at `/api/*`, `sakshi-web` (Vite)
at `/*`; no service bindings — the browser calls relative `/api/...` on the same
domain. The database is a SQLite file (`SQLITE_PATH`); set `COINGECKO_API_KEY`
(and any optional AI/Firecrawl/Gemini keys) in the Vercel dashboard and leave
`VITE_API_URL` unset. Note: serverless filesystems are ephemeral per instance,
so on Vercel the SQLite file does not persist reliably across instances/deploys —
a hosted SQLite-compatible store (e.g. Turso/libsql) is the planned upgrade. The watcher does not run on
Vercel — trigger a cycle manually with `POST /api/watcher/run`. Known limitation:
background investigations, SSE live updates and chat streams assume a long-lived
process and can be unreliable under serverless freezing; a queue-based fix is
planned.

Unattended watcher:

```bash
npm --prefix api run watcher   # one cycle every WATCH_INTERVAL_MS (default 5 min)
# or: ENABLE_WATCHER=1 npm --prefix api run dev
```

Keys live in the repo-root `.env` (gitignored, server-side only — never `VITE_*`):

| Key | Required | What |
|---|---|---|
| `COINGECKO_API_KEY` | **Yes** | CoinGecko API (Pro/Analyst unlocks traders + pagination) |
| `MODEL_API_KEY` or `AI_API_KEY` | No | AI explanations/agent loop; unset = fully deterministic |
| `AI_AGENT_LOOP=1` | No | Enable the model-driven tool loop instead of the fixed pipeline |
| `GEMINI_API_KEY` | No | Embeddings for semantic intake; unset = text/web resolution only |
| `FIRECRAWL_API_KEY` | No | Web evidence + actor identity reporting |
| `SOLANA_RPC_URL` | No | Defaults to public mainnet-beta; a private/Helius RPC improves funding traces |
| `ALLOW_REGISTRATION` | No | Optional; enables registration after the first account exists |

### Authentication

Protected operator access only (single- or multi-operator password auth) —
finding content is unchanged. Passwords are hashed with scrypt (`node:crypto`,
per-user salt). Sessions are opaque tokens in HttpOnly, SameSite=Lax cookies;
only SHA-256 hashes of the tokens are stored, with a 7-day expiry. Login is
rate-limited (10 failed attempts in 15 minutes → `429`). Create the first
account from the login screen's create-account mode; set
`ALLOW_REGISTRATION=1` only if you want open registration later.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/cases?status=&minScore=` | Feed, newest first |
| `GET /api/cases/:id` | Case: token, findings+evidence, wallet graph, timeline, exit exposure, holders/traders, snapshots |
| `GET /api/cases/:id/actors` | Actors identified for a case |
| `GET /api/actors` | Cross-case actor index |
| `GET /api/cases/:id/trace` | Agent tool-call log for a case |
| `GET /api/cases/:id/stream` | SSE live investigation events |
| `POST /api/cases` `{mint}` / `{subjectType,subjectId}` / `{subjectId}` / `{text}` | Open + investigate (async, `202`); auto-detects token/wallet/transaction; free text resolves semantically |
| `POST /api/chat` `{caseId?, messages}` | SSE chat stream (`reasoning`/`delta`/`widgets`/`actions`/`done` events) |
| `GET /api/exit?mint=` | Exit exposure for any mint |
| `POST /api/watcher/run` | Run one watcher cycle now |
| `POST /api/trace/transaction` `{signature}` | Reconstruct flow + forward hops, saved as a theft case |
| `POST /api/trace/wallet` `{address}` | Wallet profile + DB links, saved as an actor case |
| `GET /api/traces`, `GET /api/trace/:id` | Saved traces (backed by cases) |
| `POST /api/auth/register` | Create account (bootstrap-only: open when no users exist or `ALLOW_REGISTRATION=1`) |
| `POST /api/auth/login` | Log in (sets the session cookie) |
| `POST /api/auth/logout` | Log out (destroys the session) |
| `GET /api/auth/me` | Current user (`401` without a session) |
| `GET /api/health` | DB + key presence |

All other `/api` routes require a session (`401` without one); `/api/health`
(and the auth endpoints above) are public.

## Verify

```bash
npm --prefix api run typecheck
npm --prefix frontend run typecheck && npm --prefix frontend run build
npx --prefix api tsx api/scripts/smoke-signals.ts   # 2 synthetic scenarios: every hit carries evidence, score 100
npx --prefix api tsx api/scripts/smoke-chat.ts      # chat SSE: reasoning → deltas → widgets/actions/done; no-key fallback (stubbed model endpoint)
npx --prefix api tsx api/scripts/smoke-auth.ts      # auth service: register/login/session/rate-limit against a throwaway DB
npm --prefix api run db:migrate                      # applies api/drizzle migrations
```

Live calibration on real tokens (scores, false-positive controls, signal-by-signal)
is documented in [docs/rug-case-studies.md](docs/rug-case-studies.md) §12;
Transaction/wallet tracing is documented in [docs/tracing.md](docs/tracing.md).
