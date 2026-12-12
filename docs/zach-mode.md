# Zach mode — TRACE as "your own ZachXBT"

TRACE's goal: give everyone a personal on-chain investigator. ZachXBT is the
reference standard — pseudonymous investigator whose threads (every claim linked
to a transaction) expose rugs, hacks, and laundering, and whose alerts to
exchanges/authorities have helped freeze stolen funds.

## The three modes

| Mode | Input | Output | Status |
|---|---|---|---|
| **Rug** | New pools (watcher) or any mint | Case file: 12 signals, wallet graph, timeline, exit exposure | ✅ Built, live-calibrated (§12 of rug-case-studies.md) |
| **Hack** | A suspicious **transaction signature** | Flow reconstruction: who gained/lost SOL+tokens, top extractor/source, token movers by owner, parsed transfers, **forward hops** (extractor's next value-sending txs), endpoint classification (wallet / token-account / program-or-pool) | ✅ v1 built + live-verified |
| **Actor** | A **wallet address** | Profile: exists?, SOL + top token balances (Token + Token-2022), first funder (DB cache → RPC), DB memory: wallets it funded, siblings via funder, rug cases it appears in, recent signatures | ✅ v1 built + live-verified |

## How hack mode works (v1)

1. `getTransaction` (jsonParsed) → align account keys incl. loaded addresses →
   pre/post balance deltas per account (SOL) and per (account, mint) (tokens).
   Works for program-internal CPI movements where no plain transfer instruction exists.
2. Parsed instruction transfers reported alongside (system + SPL), never conflated
   with the delta reconstruction.
3. Top SOL gainers = candidate extractors; top losers = candidate sources (often
   pool vaults). Endpoints classified by `getAccountInfo` (owner program / token-account owner).
4. Forward tracing: page the extractor's signature history back to the incident
   window (≤20×1000), scan the first 25 post-incident transactions for
   value-sending ones, report destinations + amounts + endpoint kinds.
5. Every run persisted as a unified case (`cases` table, subject = transaction/wallet, kind = theft/actor, report in `payload`) — the saved trace list is the beginning
   of cross-incident memory: the same extractor address in two reports is visible by eye.

**Live verification (11 Dec 2026):** the documented $ZACHXBT withdrawal tx
(`4zzkLcEY…`, Jan 2025) traced end-to-end: **340.04 SOL extracted**, top extractor =
the wallet named in CoinTelegraph's investigation, top source = the pool's token
account (−340.05 SOL), token leg back to the extractor identified. Wallet profile
on the same address returned balances, DB links (none yet — memory starts empty),
and an honest funding result (heavy-history wallet → unknown, never guessed).

## Hard limits, stated plainly

- **Intent is unknowable from flow alone.** A hacked wallet drain, an insider dump,
  and a legitimate LP withdrawal (SLERF burn, $ZACHXBT's own contested withdrawal)
  can produce identical balance shapes. TRACE reports movements; humans/Zach infer intent.
- **Forward window:** scans 25 post-incident transactions per extractor and pages
  ≤20,000 signatures back. Hyperactive wallets may not reach the incident
  (reported explicitly in `forwardErrors`); fresh attacker wallets trace completely.
- **Public RPC rate limits (429)** are retried (3× backoff) and recorded per-hop;
  a private RPC URL materially improves depth. See §12 calibration notes.
- **No labels database** (cut for the hackathon): endpoints are classified by
  account type, not named ("Binance deposit #12"). Named-entity attribution
  (the OSINT half of Zach's work — handles, companies, leaked sheets) is roadmap,
  and TRACE's founding rule (describe wallets/transactions, never accuse persons)
  applies to anything found later.
- **CoinGecko's role in hack mode:** token/pool/price context and the rug-mode
  backbone. Exploit transactions themselves come from Solana RPC — CoinGecko does
  not expose raw program instructions, and TRACE doesn't pretend otherwise.

## Roadmap to "as good as Zach"

1. **Actor graph (next):** entity resolution across traces — same-cluster detection
   over unified `cases` payloads + rug `wallets` (shared funders, shared destinations,
   co-appearance), so "this extractor also appeared in case X" is automatic.
2. **Deeper forward tracing:** follow value through swaps (token→SOL conversions
   as hops), bridge credits (CCTP), and consolidation points; label mixer/exchange
   endpoints with a curated, sourced label set.
3. **Exploit characterization:** recognize drain shapes in the tx itself
   (single-tx vault emptying, mint-authority use, oracle-set price swap sequence)
   as observed patterns — description, not verdict.
4. **OSINT layer (opt-in, careful):** public labels for wallets (from published
   investigations, with sources) — never scraped/doxxed identity inference.
5. **Alerting:** watchlist watches — "any case/trace touching these addresses"
   pushed to the owner: the personal-Zach subscription.

The demo narrative: *paste a mint → rug case in minutes; paste a drain → follow
the money. Every claim linked to a transaction.*
