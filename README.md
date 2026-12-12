<img src="assets/icon.svg" width="64" height="64" alt="">

# TRACE

**Your own ZachXBT.** An autonomous agent with two modes:

- **Rug mode** — watches new Solana pools on CoinGecko, opens a case when a token
  shows rug-style patterns, and builds a case file where **every claim links to a transaction**.
- **Zach mode** — paste any suspicious transaction or wallet: TRACE reconstructs who
  gained/lost, follows the money forward hop by hop, and recalls every wallet/case it
  has linked before (cross-case actor memory).

Nobody has to start the rug investigation. For hacks, you start it with one signature.

> Founding rule: everything the agent discovers becomes a structured, traceable record.
> Each finding is tagged *observed* (a fact on-chain) or *inferred* (a hypothesis).
> The product never names or accuses a person — findings describe wallets and
> transactions, and are automated evidence-linked observations that need human review.

Built for the Superteam × CoinGecko Long Tail hackathon (AI agents track).
Submission deadline: **15 Dec 2026, 23:59 UTC** (Tuesday evening Lagos time is the real deadline).

## How it works

1. **Watch** — every 5 minutes, fetch newest Solana pools (`/onchain/networks/solana/new_pools`).
   Skip pools already seen or below $5,000 reserve; save a snapshot of each.
2. **Triage (no model)** — cheap score from reserve, buyers/sellers, volume, price change.
   Investigate only the top few newly-seen tokens per cycle.
3. **Collect** — pool trades, top holders, top traders, OHLCV for the token's main pool.
4. **Compute** — early buyers (bought within 10s of pool creation), concentration, PnL leaders.
5. **Trace funding** — up to 10 wallets, one hop, via **Solana RPC fallback**
   (`getSignaturesForAddress` → oldest tx → first inbound SOL transfer). Cached permanently.
   Helius `/funded-by` is paid-plan only, hence the fallback.
6. **Cluster + signals** — code groups wallets by immediate funder and runs deterministic
   rules: `EARLY_BUNDLE`, `SHARED_FUNDER`, `FRESH_FUNDED`, `CONCENTRATION`,
   `COORDINATED_EXIT`, `LIQUIDITY_DRAIN`, `PNL_SKEW`, `PROFIT_CONCENTRATION`,
   `SINGLE_WHALE_EXIT`, `SLOW_DRIP_EXIT`, `FANOUT_FUNDER`, and `WASH_PATTERN`
   (round-trip fleets + distributed wash + concentrated share).
   Score = sum of weights capped at 100; a case reaches the feed ("flagged") at ≥ 40.
   Thresholds were recalibrated against 15+ documented rugs — see
   [docs/rug-case-studies.md](docs/rug-case-studies.md), incl. the live run (§12).
7. **Record** — `recordFinding` refuses any finding with **zero evidence rows**.
   Observed and inferred text are stored as separate, labelled findings.
8. **Re-check** — flagged cases are re-investigated each watcher cycle, which is how
   liquidity drains and coordinated exits are caught as they happen.

**AI layer** (`api/src/modules/agent/ai.ts`, Muse Ember 1.1 via any OpenAI-compatible
endpoint — Meta Model API by default, OpenCode Zen free variant supported): the model only
*explains* what deterministic code found (case headline/summary, Zach-mode thread narrative)
and lists uncertainties. Its input is finding ids/figures only; output is shape-validated
and id-filtered; any failure falls back to templates. With no key set, everything runs
deterministically as before. Set `MODEL_API_KEY` (Meta, starts `LLM_`) or `AI_API_KEY` in
the root `.env`; `aiSummarize` appears in the agent trace when active.

**Zach mode** (`api/src/modules/tracer/`, see [docs/zach-mode.md](docs/zach-mode.md)):
paste a transaction signature → balance-delta reconstruction (who gained/lost SOL and
tokens, top extractor, token movers by owner) → follow each top extractor's next
value-sending transactions forward. Paste a wallet → profile (first funder, balances,
DB-linked wallets and cases). Movements are reported as observed facts; intent
(hack vs legitimate withdrawal) is never asserted — identical shapes occur in both.
**Web intelligence** (`api/src/modules/webintel/`): Firecrawl search+scrape gathers
reported coverage per case (news, investigator threads; source-tiered primary/
reporting/social/web, stored raw in `web_evidence`); the AI summary may cite
identities only as attributed reporting. Set `FIRECRAWL_API_KEY` to enable.

Split of trust: **code counts and matches; the model-facing agent only orchestrates
the tools and the trace.** Every tool call (input, output summary, duration, error)
is logged in `agent_tool_calls` and shown on the case page. Budgets: ≤15 tool calls
per run, ≤10 wallets traced, one funding hop, 3 retries per CoinGecko call.

### Known limitations (stated on the case pages too)

- Funding shows the **immediate** funder, not an ultimate owner — a shared funder is
  not proof of shared control. Funders that funded ≥15 wallets in our DB, or labelled
  exchange/shared-service funders, are excluded from `SHARED_FUNDER` (false clusters).
- Top holders/traders are Beta; holders cap at 40 on Solana (observed: 10 returned on
  the current key despite `holders=max`), so concentration is a lower bound.
- Trades are the last 300/24h on lower plans (more with Analyst cursor pagination —
  verified live: 904 trades ingested for one case), so very active pools may still
  miss their earliest trades — `EARLY_BUNDLE` evidence shows exactly which trades support it.
- Entry points above the token's top pool; exit exposure covers constant-product pools only.
- Top-holders `address` **verified live (Dec 2026)**: owner wallets (System-Program
  accounts), with pool accounts appearing labelled `LP` — all known pools and
  `LP`-labelled rows are excluded from concentration.
- Funding resolution is weakest on aged/heavy wallets: histories over ~6,000
  signatures report funder *unknown* (never a guessed later transfer), and public
  RPC rate limits (429) are recorded per wallet and retried next run. A private RPC
  URL improves coverage; fresh watcher pools are the easy case.

## Stack

Monorepo (npm workspaces):

| App | What |
|---|---|
| `api` | Express + TypeScript API, watcher, agent runtime, Drizzle/PostgreSQL |
| `frontend` | Vite 7 + React 19, Tailwind CSS v4 (`@tailwindcss/vite`) + shadcn/ui (`radix-nova`, `@/components/ui`) — React Flow wallet graph, custom SVG timeline |

Layout mirrors the Runmesh TS apps: `api/src/main.ts` (entry/shutdown) +
`app.ts` + `routes.ts`, shared `api/src/core/{config,log,db,http}`, and domain
modules under `api/src/modules/<name>/{index,routes,service,repository,types}.ts`
(`cases`, `agent`, `providers`, `watcher`, `system`). Frontend lives in
`frontend/src/{App.tsx, components/, lib/}`. Standalone scripts in `api/scripts/`.

PostgreSQL (Docker, port **5434** on this machine — 5432/5433 are taken by other
projects here) is the only store; the wallet graph is a query grouped by `funded_by`.
Raw CoinGecko/RPC responses are stored beside every normalized record.

Data model: `tokens`, `pool_snapshots`, `trades`, `wallets`, `wallet_activity`,
`cases`, `findings`, `evidence`, `agent_tool_calls` — see `api/src/core/db/schema.ts`.
Add-ons vs the draft schema: `tokens.name`, pool composition columns on
`pool_snapshots` (for exit exposure), `findings.inference`.

## Run it

```bash
cp .env.example .env        # then paste your CoinGecko Pro/Analyst key into .env
npm install                  # root workspaces (or per-app --prefix)
docker compose up -d postgres
npm --prefix api run db:migrate
npm --prefix api run dev     # API on :3001
npm --prefix frontend run dev     # web on :5174 (proxies /api → :3001)
```

Hosted path (backend container; Postgres + API, migrations auto-run on boot):

```bash
docker compose up -d --build   # postgres on :5434, api on :3001 (keys from root .env)
```

Unattended watcher (start Sunday, leave running so real cases accumulate):

```bash
npm --prefix api run watcher   # one cycle every WATCH_INTERVAL_MS (default 5 min)
# or: ENABLE_WATCHER=1 npm --prefix api run dev
```

Keys live in the repo-root `.env` (gitignored, server-side only — never `VITE_*`).

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/cases?status=&minScore=` | Feed, newest first |
| `GET /api/cases/:id` | Case: token, findings+evidence, wallet graph, timeline, exit exposure |
| `GET /api/cases/:id/trace` | Agent tool-call log for a case |
| `POST /api/cases` `{mint}` | Open + investigate a case on demand |
| `GET /api/exit?mint=` | Exit exposure for any mint |
| `POST /api/watcher/run` | Run one watcher cycle now (demo) |
| `POST /api/trace/transaction` `{signature}` | Zach mode: reconstruct flow + forward hops, saved as a Theft case |
| `POST /api/cases` `{subjectType, subjectId}` | Unified case creation: token (rug) / transaction (theft) / wallet (actor) |
| `POST /api/trace/wallet` `{address}` | Zach mode: wallet profile + DB links, saved |
| `GET /api/traces`, `GET /api/trace/:id` | Saved Zach-mode traces |
| `GET /api/health` | DB + key presence |

Every screen showing CoinGecko-derived values carries **“Data by Coingecko API”**.

## Verify

```bash
npm --prefix api run typecheck
npm --prefix frontend run typecheck && npm --prefix frontend run build
npx --prefix api tsx api/scripts/smoke-signals.ts   # synthetic rug: all 8 signals, score 100, every hit evidenced
```

## Build plan vs status

- **Fri 11 Dec** — scaffold, Postgres+Drizzle migrated, CoinGecko client (cache + raw
  storage + retries), watcher → `tokens`/`pool_snapshots`. ✅ (pending live key to run first real cycle)
- **Sat 12 Dec** — trades/holders/traders ingest, early buyers, RPC funding cache,
  signals+evidence ✅ built; calibrate thresholds on 5–10 known rugged/healthy tokens; test top-holders address question.
- **Sun 13 Dec** — agent loop, budgets, trace ✅ built; **start watcher and leave running.**
- **Mon 14 Dec** — graph ✅, timeline ✅, exit panel ✅ built; calibrate, pick demo case.
- **Tue 15 Dec** — 90s demo video, README (this), deploy, submit on Superteam Earn by evening Lagos.

Cut order if time runs short: exit panel → graph polish → holder chart.
Never cut: watcher, findings-with-evidence, visible agent trace.
