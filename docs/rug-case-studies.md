# Solana rug case studies — what real rugs look like, and what catches them

_Agent fleet research, Dec 2026. Five research agents investigated documented
Solana rugs by theme (celebrity/political launches, influencer tokens, pump.fun
bundles, LP-removal rugs, sniper/KOL/wash patterns). ≥10 named cases. Every
number carries a source URL; unverified figures are labelled as such._

**Why this document exists:** calibrate TRACE's detection signals against rugs
that actually happened, instead of thresholds invented at a desk. §2 is the
honest baseline of what TRACE sees today; §3–§7 are the cases; §8–§10 turn
them into a pattern taxonomy (complex → extra complex), a master data-point
list, and a tripwire catalog with verdicts on the current signals.

---

## 1. Method and grading

- Cases must be Solana tokens with a published on-chain investigation
  (Bubblemaps, Chainalysis, ZachXBT reporting, or reputable outlets quoting
  on-chain data). Community claims are labelled as claims.
- Per case: identity/promotion, supply distribution, wallet patterns, trading
  timeline, liquidity behaviour, money-out path, TRACE-signal assessment,
  new tripwires demanded by the case, complexity grade.
- **Complexity grades**
  - **Complex** — single-layer mechanism visible in one data view
    (e.g. one funder seeding a bundle that dumps together).
  - **Very complex** — multiple coordinated layers (bundle + fresh wallets +
    timed promotion, or concentration + LP control).
  - **Extra complex** — deliberate obfuscation across layers: exchange/mixer/
    multi-hop funding, paid KOLs, wash volume, LP custody tricks — the
    clusters are designed not to look like clusters.

## 2. Baseline: what TRACE can see today (and its blind spots)

Current signals (`api/src/modules/agent/signals.ts`), weights in parentheses:

| Signal | Rule (starting thresholds) | Weight |
|---|---|---:|
| `EARLY_BUNDLE` | ≥5 distinct wallets buy within 10s of pool creation | 20 |
| `SHARED_FUNDER` | ≥3 early buyers/top holders share one immediate funder | 25 |
| `FRESH_FUNDED` | ≥2 early buyers first funded <24h before first buy | 10 |
| `CONCENTRATION` | Top-10 non-pool holders >50% supply, or one >20% | 15 |
| `COORDINATED_EXIT` | ≥3 cluster wallets sell in 10 min and price falls >30% within 1h | 25 |
| `LIQUIDITY_DRAIN` | Reserve falls >50% from snapshot peak | 20 |
| `PNL_SKEW` | ≥3 of top-5 traders by realized PnL share one funder | 15 |
| `WASH_PATTERN` | Top-3 wallets >40% of fetched trade volume | 10 |

Feed threshold: score ≥40 (weights summed, capped 100).

Data actually ingested: CoinGecko new pools (watcher, 5-min cadence, ≥$5k
reserve), token top-pool composition, pool trades (last 300/24h; up to 3
cursor pages on Analyst), top holders (max 40, Solana), top traders (max 50),
minute OHLCV; immediate funder per wallet via Solana RPC (≤10 wallets/case,
1 hop, permanent cache; funders appearing ≥15× in our DB excluded as likely
shared services).

**Known blind spots before any case research (from the code):**

1. **Cadence.** Watcher snapshots every 5 min; a minutes-scale LP pull or dump
   can complete between snapshots. `LIQUIDITY_DRAIN` needs ≥2 snapshots.
2. **Trade window.** Only the last 300 trades (≤900 paged) — on an active pool
   the first-buyer window may already be paged away; `EARLY_BUNDLE`,
   `FRESH_FUNDED`, `WASH_PATTERN` all degrade silently.
3. **Bonding-curve semantics.** For pump.fun pre-graduation pools, "pool
   creation" and reserve behaviour differ from AMMs; thresholds were written
   AMM-first.
4. **One funding hop, immediate funder only.** Exchange-funded wallets are
   excluded (>15× heuristic + label match), which also deletes real clusters
   that routed through an exchange.
5. **Top-holders cap 40** and "address is owner wallet vs token account" is
   still unverified against live data — concentration is a lower bound.
6. **No off-chain inputs.** Promotion posts, paid KOLs, dev socials/history —
   none ingested. Several historical rugs were primarily off-chain events.
7. **No LP-custody data.** Who holds LP tokens, locked/burned %, who can pull —
   not fetched; exit panel only models constant-product depth.
8. **No dev/creator history.** A creator wallet's previous tokens/rugs are
   invisible; wallet age is only measured vs first buy.
9. **Case opens after triage on new pools ≥$5k** — rugs that residual-liquidity
   below joins-and-dies may never be opened at all.
10. **Thresholds and weights are uncalibrated guesses** (doc said so; this
    document is the calibration input).

---

## 3. Celebrity / political-promotion rugs

_Fleet agent A: LIBRA, HAWK, MELANIA._

### Case A1 — LIBRA ($LIBRA, Milei, 14 Feb 2025) — Extra complex

- Mint `Bo9jh3wsmcC2AjakLWzNmKJ3SgtZmXEcSaW7L2FAvUsU`, first mint 21:38 UTC 14 Feb; Milei posted the contract **3 minutes after creation** (deleted hours later); peak **$4.56B at 22:30 UTC**, −94% in 11h ([CoinTelegraph](https://cointelegraph.com/news/milei-libra-token-scandal-107m-rug-pull), [Wikipedia](https://en.wikipedia.org/wiki/$Libra_cryptocurrency_scandal)).
- **82% of supply unlocked/sellable in a single wallet cluster from the start** (alternative founder-only figure 70% — cluster definitions differ; both clear every threshold) ([Bubblemaps](https://blog.bubblemaps.io/the-libra-playbook-how-one-cluster-drained-87-million-in-a-single-hour/)). ≥8 team-linked wallets extracted **57.6M USDC + 249,671 SOL ≈ $107M** "by adding liquidity, removing liquidity and claiming fees" (Lookonchain via CoinTelegraph); scope estimates $87M–$113M by definition — **do not average**.
- **The exit was not selling:** team added one-sided LIBRA-only Meteora pools while withdrawing quote assets — **$87M in one hour, no selling required**, token −85% ([Bubblemaps playbook](https://blog.bubblemaps.io/the-libra-playbook-how-one-cluster-drained-87-million-in-a-single-hour/)). Pool **fees >$25M in the first hour** ("way out of line with trading volume"). Creator wallet DEfcyK… funded from EVM wallet 0xcEA (Avalanche); project sniper wallets funded via **Circle CCTP** bridge credits ($500k+$500k+$2.18M) made ~$6M. Dave Portnoy was privately refunded $5M by the team after losing (Davis admission). Money mostly stayed on-chain ($93.7M still held Mar 2025); alleged POPE wash-funnel ($2.76M→$24k) is Lookonchain's allegation, not established.
- **TRACE:** `CONCENTRATION` fires (70–82%). `LIQUIDITY_DRAIN` likely fires late and possibly on the **wrong pool** (extraction spread across Meteora pools; TRACE tracks top pool only). `COORDINATED_EXIT` misses *by construction* (LP removal ≠ sell trades). `SHARED_FUNDER` misses (common controller is cross-chain, ≥2 hops + CCTP). `PNL_SKEW` misses the main money (LP/fees ≠ realized trading PnL).

### Case A2 — $HAWK (Haliey Welch, 4 Dec 2024) — Very complex

- Mint `HAWKThXRcNL9ZGZKqgUXLm4W8tnRZ7U6MVdEepSutj34`, **first mint 26 Nov 2024 — ~8 days before the 4 Dec public launch** on Meteora ([Solscan](https://solscan.io/token/HAWKThXRcNL9ZGZKqgUXLm4W8tnRZ7U6MVdEepSutj34)). Peak $490M mcap → ~$60M in 20 min ([BBC](https://www.bbc.com/news/articles/c89xvjkzzyvo)).
- Distribution disputed by definition: **96% in 10 interconnected wallets** (community-note claim) vs **80–90% insiders+snipers**; one wallet bought a reported **17.5% for ~$993k, sold <2h later for ~$1.3M profit** ([Independent](https://www.independent.co.uk/life-style/hawk-tuah-crypto-coin-welch-scam-rugpull-b2659849.html)). Team claimed Welch 10% locked 1yr, no KOLs given free tokens, team "hasn't sold one token" — all **team claims, unverified/contested**. Documented profit is sniper-side: a Naseem-network wallet made $1M on HAWK and fed the same split-wallet network that took $109M from $TRUMP ([Bubblemaps](https://blog.bubblemaps.io/trump-coin-sniper-how-naseem-made-over-100m-on-trump/)) — **sniper ≠ insider**, a distinction TRACE must model.
- Anti-sniper design (high initial Meteora fees, later dropped) deliberately spreads/delays early buys. Crash was sell-driven; no LP pull reported.
- **TRACE:** `CONCENTRATION` fires *if* a holder snapshot lands before the 17.5% wallet exits. `EARLY_BUNDLE` diluted by anti-sniper fees + wrong epoch (mint 8 days pre-pool). `LIQUIDITY_DRAIN` fires mechanically but its "liquidity pulled" inference would be **wrong** (sell-driven). New tripwires: `MINT_AGE + PREPOOL_CONCENTRATION` (firstMint >24h before poolCreatedAt AND top-10 >50% at first snapshot → "pre-allocated launch"); anti-sniper fee flag (launch fees >5% that later drop = risk modifier); gradual-insider-sell extension (cluster sells >5% supply over 24h across ≥3 windows, no single 10-min dump needed); repeat-sniper watchlist (≥$1M profit within 1h of a prior celebrity launch); pre-pool transfer graph (creator → ≥10 wallets before pool creation).

### Case A3 — $MELANIA (19 Jan 2025) — Extra complex

- Mint `FUAfBo2jgks6gB4Z4LfZkqSZgzNucisEHqnNebaRxM1P`; Meteora pool 21:08 UTC 19 Jan; peak **>$13B FDV within 4h** (thin float — FDV≠realisable), −99% over following ~8h ([CoinTelegraph](https://cointelegraph.com/news/libra-token-likely-tied-melania-memecoins-bubblemaps), [CNBC](https://www.cnbc.com/2025/01/20/melania-trump-launches-cryptocurrency-ahead-of-donald-trumps-inauguration.html)).
- **82% of supply in a single cluster at launch**, not matching published tokenomics ([Bubblemaps](https://blog.bubblemaps.io/melania-coin-melania-the-onchain-trail-linking-it-to-libra)); a **presale wallet holding 10% dumped almost immediately**; by Apr 2025 team wallets held **92%** (different definition/date). Creator funding: 4-hop Solana chain → CCTP ($900k Avalanche + $900k Arbitrum) → 0xcEA — the *same* EVM hub as LIBRA; a second route via FixedFloat swap converges on the same creator. Self-snipe wallet extracted >$2.4M.
- **Delayed extraction (distinctive):** Mar–Apr 2025, ~$2M sold via single-sided liquidity, then **50M MELANIA (~$30M) moved from community funds → split → >$3M to exchanges** ([Bubblemaps](https://blog.bubblemaps.io/huge-sell-offs-on-melania/), [Benzinga](https://www.benzinga.com/personal-finance/25/04/44778889/melania-trumps-memecoin-sees-huge-sell-offs-as-team-quietly-cashes-out-millions-in-community-funds)) — day ~70–80, via pools that may not be TRACE's monitored top pool.
- **TRACE:** `CONCENTRATION` fires. `EARLY_BUNDLE` misses the damaging act (presale *sell*, not ≥5 buys); `COORDINATED_EXIT` misses twice (presale wallet not in early-buyer/cluster set; delayed extraction outside any 10-min window on possibly the wrong pool); `LIQUIDITY_DRAIN` likely misses (main pool retained ~$6.5M). New tripwires: `PRESALE_DUMP` (pre-pool ≥1% holder sells >50% within 1h of pool open — needs holder snapshot *at* pool creation); `CREATOR_WALLET_SELL` (mint creator transfers >2% pre-pool or sells ≤24h); `TOKENOMICS_MISMATCH` (published vs on-chain clustered share >20pp; "no tokenomics disclosed" is itself the flag); `DELAYED_TREASURY_OUTFLOW` (labelled treasury → fresh wallet → exchange/sells at *any* age); `CROSS_LAUNCH_OPERATOR` (creator funded ≤3 hops incl. bridge credits by a prior flagged launch's funder → inherit risk).

### Fleet A cross-case synthesis

All three share what TRACE cannot see today: **(1) mint ≪ pool ≪ promotion ordering** — `poolCreatedAt` is the wrong epoch for all three (HAWK mint 8 days pre-pool; LIBRA mint ~24 min pre-pool, post 3 min after mint; MELANIA presale pre-pool). Add `firstMintAt` + a **pre-pool holder snapshot**; anchor early windows to both epochs. **(2) The damaging exit is often not a "sell"** — LIBRA/MELANIA extracted via one-sided LP; a `LP_EXTRACTION` signal is the highest-value addition. **(3) Funding clusters live off-Solana** (CCTP credits, FixedFloat, EVM hub 0xcEA) — treat bridge credits as fundable edges; keep a cross-token funder watchlist. **(4) Concentration thresholds are not the problem** (82%/82%/80–96% all clear easily) — failures are timing, pool selection, and trade-type blindness. Denominator discipline: press percentages mix supply/float/unlocked definitions and profit totals vary by scope ($87M–$113M for LIBRA alone) — TRACE findings must always state denominator, snapshot time, pool inclusion, and cluster definition.

## 4. Influencer-ecosystem tokens

_Fleet agent B: DADDY, MOTHER(+substitute), YE, TRUMP allocation facts._

> **Corrections from fleet B:** (1) MOTHER is documented insider-distributed, but Azalea-as-dumper is **not proven** (she denied it; later said holdings were loaned to market makers DWF/Wintermute). (2) There was **no Feb-2025 "$YE" launch** — Ye rejected a $2M offer to promote a *fake* YE token ($750k upfront + $1.25M after the post, then claim "hacked") ([BeInCrypto](https://beincrypto.com/kanye-west-rejects-crypto-scam-offer/)); the documented Ye launch is **YZY (Aug 2025)**, substituted below.

### Case B1 — DADDY (Andrew Tate, Jun 2024) — Very complex

- Mint `4Cnk9EPnW5ixfLZatCPJjDB1PUtcRpVVgTQukm9epump`, launched 9 Jun 2024 on Raydium. **40% of supply sent directly to Tate's public wallet** at 21:24 UTC launch day ([Bubblemaps](https://blog.bubblemaps.io/unmasking-the-daddy-token/)). **11 Binance-funded wallets bought ~19–20% before Tate's first tweet** (11 Jun), two further clusters ~10% more — headline **~30% across 21 insider wallets** ([Decrypt](https://decrypt.co/235020/andrew-tate-solana-token-daddy-450-insider-buying)). Peak ~$290M mcap 14 Jun; liquidity only **~$2.5M** (~0.8% of mcap). Dev sold >$400k despite denying sales. Tate's 40% was later *burned*, not sold — "promoter dumped" and "token was clean" are both wrong.
- Single insider: spent 13.2 SOL pre-announcement, realized ~$5.6M profit (2,875×) via split wallets ([ForkLog/Lookonchain](https://forklog.com/en/insider-gains-5-6-million-from-andrew-tates-meme-token)).
- **TRACE:** `CONCENTRATION` **fires** (40% single wallet). Everything else misses: `SHARED_FUNDER` structural miss (cluster shares *Binance* + similar amounts/timing, not one immediate wallet — TRACE excludes exactly this), `COORDINATED_EXIT` misses (selling spread over hours/days, 13 Jun burst $800k/2h from one wallet), `PNL_SKEW` misses (no funder cluster). New tripwires: `PRE_PROMO_ACCUMULATION` (>10% supply bought pre-promoter-post/48h — needs post timestamp); `CEX_SOURCE_CLUSTER` (≥5 wallets, same CEX, <24h window, similar amounts ±25%, pre-promo — cluster key = label+timing+amount, not funder address); `PROMOTER_WALLET_STAKE` (>20% supply = critical regardless of "never sell"); `LIQUIDITY_VS_MCAP` (reserve/mcap <2% while top-10 >30%); `HEADLINE_BURN_DISCOUNT` (value burns at pool depth, not mark-to-market — "$114M burn" vs $2.5M real liquidity).

### Case B2 — MOTHER (Iggy Azalea, May–Jun 2024) — Very complex

- Mint `3S8qX1MsMqRbiwKg2cQyx7nis1oHMgaCuc9c4VfvVdPN`; peak ~$194M mcap (later reporting), terminal −99.5%. Bubblemaps: **insiders bought 20% at launch, before Azalea's announcement, dumped ~$2M** ([CryptoBriefing](https://cryptobriefing.com/insider-meme-coin-profit/)). Key wallet `JEEt3D1…` received **127.5M (12.75%) directly from the deployer** (28 May 21:00 UTC, pre-announcement), split into **7 wallets**, sold 81% for ~$1.4M; connected trio sold another 8% for ~$800k. Azalea denied dumping and later disclosed holdings were **loaned to DWF Labs/Wintermute** as market makers. **TRACE must not label her wallet** — shown: deployer→insider transfers; not shown: promoter control.
- **TRACE:** `EARLY_BUNDLE` misses (biggest holder got tokens by *deployer transfer*, not pool buys); `SHARED_FUNDER` partial (trio funded by JEEt's SOL sends — detectable only if all 3 fall in TRACE's ≤10 traced universe); `CONCENTRATION` timing-dependent (20% post-split dilutes under triggers). New tripwires: `DEPLOYER_TRANSFER_PRE_ANNOUNCE` (>5% single / >10% cluster from deployer in first 24h pre-post); `SPLIT_THEN_SELL` (>5% holder → ≥5 wallets → >50% sold/48h); `TRANSFER_GRAPH ≠ TRADE_GRAPH` — add an SPL-transfer signal class, since OTC allocations bypass pools entirely. (See also §7 Case E2 for the fake-IGGY/Sahil complex.)

### Case B3 — YZY (Ye, Aug 2025) — Extra complex

- Mint `DrZ26cKJDksVRWib3DVVsjo9eeXccc7hKhDJviiYEEZY`. Official allocation: **20% public / 10% liquidity / 70% vested to Yeezy Investments LLC**; on-chain top-4 wallets held ~80% at launch ([Bubblemaps](https://blog.bubblemaps.io/yzy-the-first-buyer-was-the-trader-who-made-100m-on-trump/), [DL News](https://www.dlnews.com/articles/people-culture/kanye-tweets-yeezy-money-here-yzy-token-crash-70-post-launch/)). Pool pre-created 17–18 Aug with test txns 20 Aug; announcement + snipes 21 Aug 01:53–01:54 UTC; +1,400% to $3, −70–74% within a day. **11 wallets captured ~30% of all profits** ($66.6M total); 73.8% of 70,201 traders lost.
- Wallet patterns: first buyer linked via multi-hop trail to Naseem (> $100M on $TRUMP); **14 wallets linked to Hayden Davis** (LIBRA facilitator) funded from CEXs *the day before*, bought 1 min after announcement, **$12M profit** via CCTP/shared-deposit trails; one wallet knew the contract pre-announcement and probed buys the day before. Counterexample: a $1.55M whale *lost* ~$500k — size ≠ guilt.
- **TRACE:** `CONCENTRATION` fires (80% top-4). `EARLY_BUNDLE` **misses on anchor error** — pool created days before announcement, snipes anchored to the *post*; even an announcement anchor needs a 60s window. `SHARED_FUNDER`/`FRESH_FUNDED`/`PNL_SKEW` miss (CCTP bridges, shared CEX *deposit* addresses, multi-hop — invisible at 1 hop). New tripwires: `ANNOUNCEMENT_ANCHORED_EARLY_BUY` (anchor = min(poolCreation, firstTrade, promoterPost); ≥5 wallets or ≥$500k in first 60s post-announcement → critical); `PRE_KNOWLEDGE_PROBES` (buy attempts/pre-txns before announcement from later-big buyers); `MULTI_HOP_CLUSTER` (2-hop + CCTP endpoints + shared deposit addresses for top traders); `REPEAT_SNIPER_HISTORY` (cluster with >$1M realized PnL in a prior celebrity launch buying in minute 1 — describe wallets, never accuse persons); `PROFIT_CONCENTRATION` standalone (top-10 PnL >25% of positive PnL + >50% from first-10-min buyers, **no funder precondition**); `FLOAT_RATIO` (vested+team+locked >50% → report float-adjusted mcap); `DORMANT_POOL_PRESEED` (liquidity ≥48h pre-announcement, near-zero trades → widen early windows).

### Case B4 — Official $TRUMP allocation facts (Jan 2025) — Very complex

- Mint `6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN`. **80% to CIC Digital/creators** (locked 3–12mo, then daily unlocks over 24mo), 10% liquidity, 10% public ([TRM Labs](https://www.trmlabs.com/resources/blog/tracing-trump), [Bloomberg](https://bloomberg.com/graphics/2025-trump-token-memecoin-crypto-finance)). Creator entities extracted **~$100M in trading fees in <2 weeks** ([Reuters](https://reuters.com/markets/currencies/trumps-meme-coin-made-nearly-100-million-trading-fees-small-traders-lost-money-2025-02-03)). No sudden LP withdrawal — TRM explicitly saw no rug-pull hallmarks at that date.
- **Sniper (contested insider status):** one wallet bought $1.09M in the **first second**, split into 9 wallets, realized **$109.4M profit** over weeks ([Bubblemaps](https://blog.bubblemaps.io/trump-coin-sniper-how-naseem-made-over-100m-on-trump)). Cluster linked to trader Naseem, who **denied insider knowledge** (claimed he spotted a Meteora admin wallet flipping pool status; first attempt 2h *before* announcement). Wallet facts are not contested; insider label is.
- **TRACE:** `CONCENTRATION` fires trivially but can't distinguish *locked vesting* from *liquid insider* holdings. `EARLY_BUNDLE` misses (single wallet <5; pool pre-created). New tripwires: `FEE_EXTRACTION` (creator fee wallets >$10M/14d); `PRE_ANNOUNCE_POOL_PROBES` (trade attempts before go-live → "someone knew the launch time"); `SPLIT_CLUSTER_PNL` (post-buy splits ≥5 wallets dominating token PnL — visible via transfer graph from first buyer).

### Fleet B synthesis — systematic misses across celebrity launches

**Fires reliably today: only `CONCENTRATION`** (all four cases) — necessary, nowhere near sufficient at weight 15.

1. **Wrong time anchor.** YZY/TRUMP pools pre-exist announcements by days/hours; snipes anchor to the *post* (60s: Davis; 1s: Naseem TRUMP; announcement+1min: Naseem YZY). Anchor all early windows to `min(poolCreatedAt, firstRealTrade, promoterPostTime)`, widen to 60s.
2. **Wrong graph.** MOTHER = deployer *transfer*; TRUMP/YZY clusters = *post-buy splits*; Davis = CCTP + shared deposits. TRACE needs (a) SPL transfers from deployer/top holders, (b) 2-hop funding incl. bridge endpoints and shared CEX deposit addresses.
3. **CEX-funded clusters are the normal shape** (DADDY's 11 Binance wallets; Davis day-before CEX funding). Refine exclusions: never cluster on hot-wallet address, but do cluster on funder *label + timing + amount similarity*.
4. **`PNL_SKEW`'s funder precondition hides the strongest evidence** (YZY 11 wallets ≈30% of profit; TRUMP cluster $109M). Add standalone `PROFIT_CONCENTRATION`.
5. **Promotion timing is a first-class data point.** DADDY +19–30% pre-tweet, MOTHER 20% pre-post, YZY/TRUMP pre-announce probes — without a promoter-post timestamp feed TRACE anchors to the wrong event. Paid-promo detection is inherently off-chain (Feb-2025 YE offer: $750k + $1.25M, 8h post, claim-hack).
6. **Headline mcap ≠ float** (TRUMP 80% vested, YZY 70%, DADDY 40% promoter-held). Report float-adjusted cap; separate locked-vs-liquid concentration.

**Calibration targets from fleet B:** pre-promo accumulation >10% supply/48h; deployer direct-transfer >5% single or >10% cluster pre-announce; announcement-60s buys ≥5 wallets or ≥$500k; split-then-sell (>5% → ≥5 wallets → >50% sold/48h); profit concentration top-10 >25% of positive PnL; liquidity/mcap <2% with top-10 >30%; creator fee inflows >$10M/14d; repeat-sniper cluster in launch minute 1.

## 5. Pump.fun bundle rugs

_Fleet agent C: 3 named bundle cases + the generic playbook with study numbers._

### 5.1 Generic playbook — population numbers (three studies, three definitions — do not merge)

| Study | Rule | Headline |
|---|---|---|
| Solidus Labs 2025 ([report](https://www.soliduslabs.com/reports/solana-rug-pulls-pump-dumps-crypto-compliance)) | >7M pump.fun tokens; "collapsed" = <$1k liquidity end state | **98.6%** below $1k; Raydium median rug **$2,832** |
| Chainalysis 2025 ([report](https://www.chainalysis.com/blog/crypto-market-manipulation-wash-trading-pump-and-dump-2025/)) | ≥65% liquidity removed + inactive 30d + >100 txs | **3.59%** of 2.06M launches; **94% rugged by pool creator**; median lifespan **0 days** |
| Anceta Oct 2026 ([report](https://anceta.com/research/solana-rug-pull-report-october-2026)) | 346,512 launches read from chain; rug = ≥80% below peak with creator/insider selling | **27.5% of traded tokens rugged**; **87.4% were insider sell-offs, only 5.9% LP pulls**; 65.4% ≥80% below peak **within 1 minute** |

Speed is defining: dev's first sale within 1 minute on **65%** of launches ([Bitquery, 8.2M launches](https://bitquery.io/investigations/pump-fun-snipers-bundles)); only **1 in 58 graduated**; 79% never traded after launch day ([Bitquery](https://bitquery.io/investigations/solana-launchpad-year)). A 5-min watcher cycle is *slower than the median rug*.

Bundle mechanics at scale ([Bitquery bundles study](https://bitquery.io/investigations/pump-fun-snipers-bundles)): non-dev buyer in block 0 on **38%** of coins; dev wallets in block 0 on 21%; identification via create-tx membership or tx positions 1–4 after launch (Jito bundles ≤5 txns; validated 185/186); dev wallets took **median 10%** of bundled launches; devs+bundles made ≥$579M vs sniper bots $31.5M. MELT dataset (41,470 migrated tokens): average **36.5% of supply held by coordinated accounts** at migration; merging bundle-linked holders raises top-10 share **+24pp** for high-risk launches ([arXiv](https://arxiv.org/html/2602.13480v2)). Creator history: coins from a creator with an earlier rug rugged **46.9%** vs 12.8% without ([Anceta](https://anceta.com/research/solana-rug-pull-report-october-2026)). Bubblemaps bundle guide: >30% bundled = "launch was engineered".

**Playbook:** pre-fund fresh wallets (exchange withdrawals or multi-hop, hours–months ahead) → bundle block-0 buys (median 10%, engineered 40–82%) → redistribute to flatten holder list → promotion post is the demand event insiders sell into → exit by *selling* (87.4%), not LP pull (5.9%); on a bonding curve the creator *cannot* pull liquidity pre-graduation → repeat from same creator wallet.

### Case C1 — $JASON (Jason Derulo, pump.fun, Jun 2024) — Complex

- Mint `6SUryVEuDz5hqAxab6QrGfbzWvjN8dC7m29ezSvDpump`. Bubblemaps: largest holder **11%**, clusters **18% + 22%**, combined **51% linked to Sahil Arora**, "sold almost everything right after [Derulo] tweeted", ~$180k profit ([Bubblemaps](https://blog.bubblemaps.io/jason-derulo-and-the-jason-token-separating-fact-from-fiction)). Timeline: creation → Derulo promo ~5h later → +1,515% to $1.85M in 5 min, crash to ~$200k. Token-transfer-funded (Sahil wallet → Derulo wallet), SOL funding unpublished.
- **TRACE:** `CONCENTRATION` likely fires (51% clusters); `COORDINATED_EXIT` likely fires if cluster identified (−89% post-tweet); `EARLY_BUNDLE` unknowable (5h creation→promo gap); `SHARED_FUNDER` unknowable/lean-miss (links are token transfers, TRACE traces first SOL).

### Case C2 — $NEIRO Solana `CTJf…` (pump.fun, Jul 2024) — Very complex (identity confusion)

- Three same-ticker NEIROs competed across Solana/Ethereum — Bubblemaps' subject is the first Solana NEIRO to $100M (mint `CTJf74cTo3cw8acFP1YXF3QpsQUUBGBjh2k2e8xsZ6UL`, 21:05 UTC 27 Jul 2024) ([Bubblemaps](https://blog.bubblemaps.io/the-battle-of-neiro)). Dev bought at deployment (3 SOL), sold 68M NEIRO for **15,511 SOL ($2.85M) through multiple wallets**; Bubblemaps: dev cohort realized **$3.3M within 12h**, all deployer-connected addresses **>$5.7M** ([CoinTelegraph](https://cointelegraph.com/news/neiro-memecoin-developer-makes-2-85m-profit-after-apparent-rug-pull)). Dev cohort flow ≈9.75% of supply.
- **TRACE:** `CONCENTRATION` likely **misses** (9.75% flow under both legs — bond-curve devs can't take 40% cheaply without moving price; concentration shows in *PnL*, not snapshot holders); `PNL_SKEW` lean-miss (funding links unpublished); lesson: quote scope/timestamp or mislead — three profit estimates ($2.85M/$3.3M/$5.7M) by cluster scope.

### Case C3 — $WAP (Cardi B, Solana, Oct 2024; launch venue unverified) — Very complex

- Mint `Bz7vVzQhm2KMW1XgcrDruYega1MiwrAs1DQysrx4tFkp`. Bubblemaps: **60% bundled at launch; 15 snipe wallets all funded by a single CEX address**; within ~4h tokens transferred 1-to-1 to **~100 new addresses** "to hide from Bubblemaps"; insiders dumped $500k ([Bubblemaps](https://blog.bubblemaps.io/high-stakes-hidden-risks-the-price-of-hype-is-centralization-in-memecoins)). Exit was a **drip by design**: only 3% of bundle sold in 12h because pool held ~$310k SOL ([Decrypt](https://decrypt.co/285099/cardi-b-wap-solana-meme-coin)).
- **TRACE:** `SHARED_FUNDER` is a **structural miss** — the one true funder is a CEX hot wallet, exactly what TRACE's ≥15×/label exclusions suppress (without exclusions it would false-fire on every legit CEX-funded cohort — needs the discriminating pattern in tripwire T3 below); `CONCENTRATION` raw likely misses (60% over 15→100 wallets); `COORDINATED_EXIT` misses (drip, not 10-min dump); `EARLY_BUNDLE` evidence likely scrolled past the last-300 window (>20,000 txns in first hours).

### Case C4 — AVA AI (pump.fun, Nov 2024; revealed Dec 2025) — Very complex

- Mint `DKu9kykSfbN5LBfFXtNNDPaX35o4Fv6vJ9FKk7pZpump`. Bubblemaps: **23 wallets incl. deployer bought ~40% at launch**; wallets "freshly funded just before debut through Bitget and Binance in tight time windows, similar SOL amounts, no prior activity" ([CoinTelegraph](https://cointelegraph.com/news/bubblemaps-ava-ai-token-sniping-deployer-wallets-solana), [CoinJournal](https://coinjournal.net/news/solana-ai-token-ava-ai-ava-allegedly-bundled-40-at-launch/)). Peak ~$300M FDV Jan 2025; −96% over ~11 months; revelation lag **13 months**. No published insider-sell/PnL data — documented insider-snipe, not documented rug exit.
- **TRACE:** `FRESH_FUNDED` likely fires (fresh + tight window; exact lag unpublished); `SHARED_FUNDER` structural miss/**split miss** (two exchanges, each possibly <3-wallet cluster, both exclusion candidates); `CONCENTRATION` raw likely misses at launch (40%/23 ≈1.7% avg) — fires only merged.

### Case C5 — $WOLF (Solana, Mar 2025; venue unverified) — Extra complex

- Mint `7zGKV7JTuVkpB2ERadfjxjHu2GwzLd1M7FzXLN82B1jK`. Peak **$42.9M 8 Mar 2025 → $570k by 16 Mar (−99%)**. Bubblemaps: dev sniped with multiple wallets; **82% of supply in one cluster** ([Bubblemaps](https://blog.bubblemaps.io/wolf-how-the-libra-creator-tried-to-hide-his-next-token), [The Block](https://www.theblock.co/post/346504/libra-token-facilitator-hayden-davis-connected-to-40-million-crash-of-wolf-memecoin-bubblemaps)).
- **Funding is the extreme case:** creator wallet traced through **17 addresses and 5 cross-chain transfers**, wallets **funded months before** launch — designed to defeat exactly TRACE's 1-hop + freshness signals.
- **TRACE:** `CONCENTRATION` likely fires (82% cluster); `SHARED_FUNDER` + `FRESH_FUNDED` are **designed misses** (multi-hop, cross-chain, months pre-funded); 1-hop Solana RPC cannot see this cluster.

### 5.2 Where the current 8 signals systematically bend (fleet C)

1. **`poolCreatedAt` ambiguity breaks `EARLY_BUNDLE` on graduated tokens.** pump.fun trades first on a bonding curve; if TRACE's main pool is the post-graduation AMM pool, *all launch buys precede `poolCreatedAt` and are excluded by construction* (hard filter `firstBuy ≥ poolCreatedAt`). JASON/AVA/NEIRO all sit in this trap. Fix: anchor to mint/bonding-curve creation slot via RPC; record pool type.
2. **Last-300-trades window erases the launch** on active pools (WAP >20k txns in first hours). Mitigation: Analyst `trades/range` oldest-page pagination.
3. **Exchange/bundler funders break `SHARED_FUNDER` twice:** exclusions delete AVA/WAP's true funder; Jito fee-payer may be bundler infrastructure. Discriminator in AVA was *similar amounts + tight window + zero prior activity*, not funder identity.
4. **1-hop funding misses designed obfuscation** (WOLF 17 hops cross-chain; WAP redistribution to wallets that never bought — breaks `PNL_SKEW`'s trader-cluster join).
5. **`CONCENTRATION` on raw holders misses the dominant structure** (bundles engineered flat: WAP 60%/15→100, AVA 40%/23; MELT +24pp after merging) — and NEIRO shows the reverse failure (9.75% dev flow never trips either leg).
6. **`LIQUIDITY_DRAIN` fires mechanically and infers wrongly on graduated tokens** (burned-LP pools lose reserve-USD whenever price falls; on bonding curves the creator *cannot* pull at all — Anceta: only 5.9% of rugs are LP pulls). Needs pool-type guard + SOL-side reserve comparison.
7. **`COORDINATED_EXIT`'s single 10-min window misses drip exits** (WAP 3%/12h, NEIRO 12h multi-wallet) and curve sells where "cluster" is just the dev.
8. **Cadence vs speed:** median rug ≥80% down by minute 1; 5-min watcher + $5k triage skip opens cases post-mortem. Durable evidence = block-0 trades + funding — exactly what the 300-window discards.

### 5.3 New tripwires (fleet C)

| # | Tripwire | Rule + threshold | Catches |
|---|---|---|---|
| T1 | `BLOCK0_BUNDLE` | ≥3 distinct non-creator wallets buy in launch slot / tx positions 1–4, combined ≥10% supply (≥20% critical, ≥50% severe) — Bitquery-validated Jito test | JASON?, NEIRO?, AVA, WOLF? |
| T2 | `MINT_ANCHORED_EARLY` | Re-anchor early-buy windows to mint/bonding-curve creation (≤10s **and** ≤2 slots), incl. pre-AMM buys; label pool type | All graduated cases |
| T3 | `EXCHANGE_FUNDED_FRESH_CLUSTER` | ≥10 wallets funded <24h pre-launch from same labelled CEX (≤2 exchanges), amount CV <0.25, zero prior txns, ≥80% first-buy ≤10 min after funding | AVA (23), WAP (15) — discriminating replacement for blanket exclusion |
| T4 | `FANOUT_FUNDER` | One wallet funds ≥10 distinct first-buyers <24h pre-launch (any label); report count even when excluded from `SHARED_FUNDER` | WAP-type seeding |
| T5 | `MERGED_CONCENTRATION` | Merge top-40 holders by shared funder (≤2 hops) before top-10 test; fire if merged top entity >30% or merged top-5 >50% even if raw ≤50% | WAP, AVA, WOLF (MELT +24pp) |
| T6 | `DEV_SELL_SPEED` | Creator first sell <60s after first buy **and** creator+block0 wallets sell ≥50% of launch buys ≤10 min (component score, 65% base rate) | Generic playbook |
| T7 | `INSTANT_GRADUATION` | Graduation ≤2 blocks/≤60s with creator/bundle ≥50% at graduation — treat as risk, not success (42% of graduations ≤2 blocks, 29.7% creator ≥50% — MemeFees) | Engineered launches |
| T8 | `REDISTRIBUTION_HOP` | ≥10 wallets receive token by *transfer* from block-0/cluster wallets ≤1h, ≥50% of recipients sell ≤24h | WAP 15→100 |
| T9 | `SLOW_DRIP_EXIT` | Cluster sells in ≥3 separate 10-min windows/24h, cumulative ≥20% of cluster holdings, price −50% from peak | WAP, NEIRO |
| T10 | `CREATOR_HISTORY` | Creator ≥20 launches/24h or ≥1 prior rug-pattern token → elevate (46.9% vs 12.8%) | Serial devs (49% of launches from ≥100-coin wallets) |
| T11 | `CO_PURCHASE` | ≥3 wallets buy *and* sell inside one tx/slot (same-tx co-signers; MELT co-purchase = 9.16% of supply) | Bundle co-signing |

**Out of current reach (mark unknowable, don't fake):** WOLF-style cross-chain multi-hop funding; Jito bundle membership (needs bundle record per launch tx); oldest trades beyond the 300-window (needs `trades/range`).

## 6. Liquidity-removal rugs (and the SLERF edge case)

_Fleet agent D: SLERF, 2 named LP-pull rugs, generic LP-playbook._

**Headline for TRACE:** a classic LP pull is *one transaction* by the LP holder,
median **7–23 minutes** after pool creation in sourced studies (§6.4). A 5-min
snapshot cadence can *record* a completed pull but cannot *warn* before it.
Pre-rug detection must come from LP-custody checks at discovery; post-rug
confirmation from reserve-velocity + LP-supply-drop, not reserve-vs-peak alone.

### Case D1 — SLERF (Mar 2024), the "$10M burn" that probably was NOT an LP pull — Complex

- Mint `7BgBvyjrZX1YKz4oh9mjb8ZScatkkwb8DzFx7LoiVkM3`; presale 17–18 Mar 2024 (~50k–54,163 SOL ≈ $10M; sources disagree on exact total); plan was 50% LP / 50% presale airdrop of 1B supply ([CoinDesk](https://www.coindesk.com/markets/2024/03/18/solana-meme-slerf-notches-17b-in-volume-after-developer-loses-all-presale-funds), [The Block](https://www.theblock.co/news/ecosystems/2024-03-18-solana-memecoin-slerf-burn-283025)).
- **What happened was a burn of tokens in the dev wallet, not a withdrawal of pool reserves:** intending to burn LP tokens, the dev ran a wallet-wide incinerator that also burned the 500M airdrop allocation sitting in the same wallet ([CryptoPotato](https://cryptopotato.com/trending-meme-coin-slerf-accidentally-burnt-10m-of-presale-funds)). Burning LP tokens *locks* pool reserves permanently — economically opposite to pulling them; price pumped +242% in the hour after ([Decrypt](https://decrypt.co/222207/solana-meme-coin-slerf-racks-up-2-billion-in-volume-despite-dev-burning-presale-funds)).
- **Counter-claim (unresolved):** the creator allegedly removed **1,050 SOL from the pool just before the burn** ([CoinTelegraph](https://cointelegraph.com/news/slerf-memecoin-launch-accident-or-intentional-community-debates)). If verified, that's a partial creator LP withdrawal — pattern-relevant even if the burn was accidental. Intent is disputed; do not label SLERF a malicious rug. Holders were eventually refunded **53,359.62 SOL to 25,444 wallets in Oct 2025**, ~19 months later ([Decrypt](https://decrypt.co/345284/solana-meme-coin-slerf-refunds-investors-year-after-burning-10-million)).
- **TRACE:** `LIQUIDITY_DRAIN` misses *by design* (reserves locked, not drained) — SLERF is a false negative for presale-loss detection, true negative for LP-pull. Detection needs watching the **creator wallet's token burns**, not pool reserves. New tripwires: `PRESALE_WALLET_TOKEN_BURN` (creator burns/sends-to-burn ≥10% supply ≤24h while airdrops ≈0 — distinguish base-token burn (bad) from LP-token burn (locks pool, intended)); `CREATOR_LP_WITHDRAW_BEFORE_BURN` (creator LP-out ≥10% reserve ≤60 min before a ≥10% base burn → human-review flag, intent-ambiguous).

### Case D2 — Catwifhat ($CIF, Dec 2023): two LP rugs, takeover between them — Complex

- Mint `G3vWvAaXPHCnncnyAbq6yBRXqfRtEV3h7vExzasZeT6g`, Raydium pool `DoXRUh3N…`; 1B minted to deployer, **100M (10%) each sent to two wallets at creation**, 800M (80%) into pool with **1 SOL** ([CoinTelegraph](https://cointelegraph.com/news/meet-the-solana-meme-coin-that-suffered-two-rug-pulls-but-still-survived)).
- **Rug #1 (launch morning):** both pre-loaded wallets dumped within minutes (→1.24 and 2.62 SOL), deployer removed LP, pool left with 0.002 SOL. Total dev-side take ~3.86 SOL. Pool far below TRACE's $5k watcher threshold.
- **Rug #2 (24 Dec):** a single investor had bought >55M CIF, deposited it into the pool (**~92% of pool TVL**), and become social manager; then in two txs removed **~2,499 SOL + ~157M CIF** ("removing 92% of its liquidity"); mcap −76% from peak.
- **TRACE:** `EARLY_BUNDLE` misses (allocations by *transfer at mint*, not buys ≤10s); `SHARED_FUNDER` likely misses (2 wallets <3; token transfers, not SOL funding); `CONCENTRATION` misses where it matters (two 10% holders ≈20% top-10 at launch; the fatal concentration was **LP-wise 92% single-holder — TRACE has no LP-concentration signal**); `COORDINATED_EXIT` misses Rug #1 on count (exactly 2 sellers); `LIQUIDITY_DRAIN` fires Rug #2 post-hoc if snapshots bracket it. New tripwires: `LP_CONCENTRATION` (>50% LP single EOA critical, >25% warning — would have flagged Rug #2 days early); `MINT_TIME_INSIDER_ALLOCATION` (≥2 wallets ≥5% each by transfer ≤1h from mint); `SINGLE_LP_RESEED_AFTER_RUG` (takeover ≠ safety; restart custody checks per pool epoch).

### Case D3 — Justice for ZachXBT ($ZACHXBT, 21 Jan 2025): gifted-supply LP withdrawal — Very complex

- Mint `M5MFPbS4X6eYek21xhFU38DTavMLuGY9eyC5p8Tpump`; **50% of supply (500M) airdropped to ZachXBT's public wallet** ([CoinTelegraph Magazine](https://cointelegraph.com/magazine/zachxbt-rug-pull-unpaid-work)). He added single-sided liquidity with gifted tokens, then withdrew **340 SOL + 15,771 SOL** (later redepositing 96M tokens); ~16,349 SOL (~$4.3M) sent onward (recipient reporting conflicts: Wintermute vs intermediaries). He framed it as compensation for unpaid investigative work; "rug" label contested.
- **Mechanism care:** canonical pump.fun graduation LP is burned at migration — what he withdrew was **his own added LP position**, not "100% of pool". Reserve before/after % unsourced. GeckoTerminal reports 54.56% of buys bundled for this pool.
- **TRACE:** `CONCENTRATION` fires only in the pre-deposit window (50% single wallet); `COORDINATED_EXIT` misses (single-actor LP withdrawal — remove-liquidity txs may not appear as `sell` trades at all: **structural blind spot**); `PNL_SKEW` misses (needs ≥3 cluster members). New tripwires: `GIFTED_SUPPLY_LP` (≥20% by transfer → LP-add ≤24h = custody flag); `LP_POSITION_WITHDRAWAL_EVENT` (remove-liquidity ≥20% of quote reserve in one tx, net of redeposits ≤10 min, ingested as its own event); `SINGLE_ACTOR_EXIT` (1 wallet with >20% supply or >50% LP causing >30% drop/1h is exit-critical without a cluster).

### 6.4 The generic LP-pull playbook (sourced studies)

Mechanisms: (1) **hard pull** — creator seeds pool (often ~85 SOL mimicking graduation), waits, withdraws ≥90% in one tx; (2) **soft rug** — insiders sell supply into buyers, LP untouched (dominant pre-graduation on bonding curves, where no LP exists to pull); (3) **curve-skip fake graduation** — dev opens own pool sized like a graduation, keeping LP; (4) **pull-and-dump**.

LP custody is the pre-rug observable: unlocked-in-EOA (anyone holding LP can pull any block) vs timed-lock vs permanent burn — and *partial* burns leave the remainder pullable. At pump.fun graduation the canonical LP is burned, so post-graduation crashes are usually dumps, not pulls — unless a separate user-created pool exists. TRACE must label canonical-vs-user pools per mint.

| Study | Universe | Finding |
|---|---|---|
| Solidus Labs ([report](https://www.soliduslabs.com/reports/solana-rug-pulls-pump-dumps-crypto-compliance)) | 388k Raydium V4 pools | ~93% soft-rug characteristics; median pull **$2,832** |
| Chainalysis 2025 ([report](https://www.chainalysis.com/blog/crypto-market-manipulation-wash-trading-pump-and-dump-2025/)) | 2.06M tokens launched | 74,037 (3.59%) flagged; **94% of pools rugged by pool creator**; median time-to-abandon **0 days** |
| Bitquery PumpSwap curve-skip ([investigation](https://bitquery.io/investigations/solana-launchpad-year)) | 451k dev-opened pools (median 85 SOL) | **99% emptied by opener; median 12 min; 87% within 1h** |
| Dexsnipe Raydium CPMM, 30d ([study](https://www.dexsnipe.com/raydium-sniper-bot)) | 2,570 hand-opened pools | **68% fully withdrawn; median 22.8 min**; pools with ≥90% supply deposited pulled at 76–81% |
| Bitquery Meteora DAMM v2 ([investigation](https://bitquery.io/investigations/meteora-pools-emptied)) | 1.02M pools | 89% drained; **79% within 1h; median drain 7 min** |

**False-positive traps:** LP *burn* (locking) vs LP *pull* (theft) differ only by destination+mint — conflating them false-alarms every legit launch; migrations, CLMM fee collection, and MM rebalances also move reserves. Creator LP-withdrawal-before-burn (SLERF pattern) is genuinely ambiguous — flag for review, never auto-accuse (TRACE founding rule).

### Consolidated LP tripwires (fleet D)

**Pre-rug (at discovery):** `LP_CUSTODY_UNLOCKED` (single EOA >50% LP supply → critical, >25% → warning; LP-mint holders vs pool LP supply); `LP_BURN_LOCK_FRACTION` ((burned+locked)% <90% warning, 0% with reserve >$50k critical); `LP_HOLDER_IS_CREATOR` (top LP holder ∈ creator/cluster, >10%); `FULL_SUPPLY_POOL` (≥90% supply deposited + unlocked → 76–81% pull rate); `LOCK_EXPIRY_NEAR` (unlock ≤7d → warning, ≤24h → critical); `CANONICAL_VS_USER_POOL` (label per pool; only user pools get pull-risk scoring).

**During (velocity):** `RESERVE_VELOCITY_1_INTERVAL` (≥50% USD reserve fall between snapshots ≤5 min apart **with LP supply falling** — swap-only falls have flat USD + constant LP supply); `LP_SUPPLY_DROP_TX` (LP supply −≥20% in one tx/interval by creator/top-LP/cluster, even if reserve drop <50%); `RESERVE_VELOCITY_TIERED` (≥30%/15min or ≥50%/1h from local peak); `CADENCE_ESCALATION` (pools <1h old with unlocked LP polled every 30–60s for the first hour — median pull is 7–23 min vs TRACE's 5-min default).

**Consequence:** `EXIT_IMPOSSIBILITY` — simulate selling 0.1% of supply / $1,000 against current vault balances: impact >50% warning, >90% critical. Computable from composition fields TRACE already snapshots.

**Events/custody:** `LP_REMOVE_EVENT_INGEST` (remove-liquidity as first-class events, never inferred from sell trades); `PRESALE_WALLET_BURN` + `CREATOR_LP_WITHDRAW_BEFORE_BURN` (SLERF); `MINT_TIME_ALLOCATION` (CIF); `MIGRATION_SUPPRESSION` (≥80% quote value reappears in a replacement pool ≤10 min → migration note, not drain).

**Data required:** per pool per snapshot — vault balances, LP-supply-in-pool, LP-mint supply, top LP holders + locker/burn status, pool creator, canonical-vs-user label, remove-liquidity events with signer. Reserve-USD alone cannot separate swaps from pulls, or burns from thefts.

## 7. Sniper / KOL / wash-trading patterns

_Fleet agent E: ≥3 named cases across sniper-coordination and wash/KOL themes._

### Case E1 — $ANSEM / The Black Bull (Jun–Nov 2026) — Extra complex

- Mint `9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump` (Token-2022), minted 16 Jun 2026 21:05 UTC ([Dune](https://dune.com/ghostiemoh/ansem-anatomy-of-a-dev-launch)). Peak ~$389–428M mcap 6–7 Jul ([Bitquery](https://bitquery.io/investigations/ansem-black-bull-four-months)); −75% by 15 Oct; still traded, not zeroed.
- **Genesis allocation by transfer:** creator wallet bought **79.2% of supply for $6,274 in the creation tx**, then within 37–50s sent **65% to a holding wallet** (`GV6UUmNx…`, Arkham-labelled, never DEX-traded before) and sold the residual for ~161 SOL ([Dune](https://dune.com/ghostiemoh/ansem-anatomy-of-a-dev-launch) / [Bitquery](https://bitquery.io/investigations/ansem-black-bull-four-months)). **11 dormant days**, then namesake claimed it 27 Jun 14:00 UTC; trades 95→25,230 in one hour.
- **Airdrop-recipient exits:** ~74M given away from the 65% bag — 50M to **9 wallets on 28 Jun, a day before the public drop**; those 9 sold **$1.18M on day one**, $2.62M by 15 Oct ([Bitquery](https://bitquery.io/investigations/ansem-black-bull-four-months)). Two Ansem-linked wallets held **58.2%** on 15 Oct, neither having sold. _(Label dispute: Dune calls the ~49% wallet "almost certainly the PumpSwap pool reserve" — pool-exclusion correctness decides this signal.)_
- **24 Nov drain (cause disputed):** one wallet sold ~87.5M (~8.8%) in ~1h, price −57%; attributed by Ansem/Bullpen to a beta breach, questioned by researchers ([CryptoSlate](https://cryptoslate.com/ansem-claims-wallet-hack-after-a-87-million-ansem-token-dump-but-on-chain-data-raises-questions/) / [Bitquery drain](https://bitquery.io/investigations/ansem-solana-wallet-drain)). On-chain shows signer, not intent.
- **TRACE:** `CONCENTRATION` fires (58.7% single holder). Everything else misses: `EARLY_BUNDLE` (1 creator buy, 65% by *transfer*), `SHARED_FUNDER`/`FRESH_FUNDED` (link is a token transfer ≤60s, not first SOL funding), `COORDINATED_EXIT` (9 recipients share a token source, not SOL funder; Nov exit = 1 wallet), `PNL_SKEW` (top PnL = sniper bots). Lifetime top-5 traders = 15% of volume — `WASH_PATTERN` correctly silent at scale, but a last-300 slice could false-fire.

### Case E2 — MOTHER vs fake IGGY / Sahil celebrity complex (May–Jun 2024) — Extra complex

- **Real MOTHER** mint `3S8qX1MsMqRbiwKg2cQyx7nis1oHMgaCuc9c4VfvVdPN`, peak $267.6M mcap 6 Jun 2024 ([Cointelegraph](https://cointelegraph.com/news/new-iggy-azalea-token-huge-insider-activity-analytics-firm)). Bubblemaps: insiders bought **20% at launch, before Azalea's announcement**, dumped >$2M. Solscan: wallet `JEEt3D1…` received **127.5M (12.75%) from the deployer** pre-announcement, split into 7 wallets, sold ~89M for ~$1.4M. Azalea denied dumping (said she held ~3%) — **shown: deployer→insider transfers; not shown: Azalea controlled JEEt**.
- **Fake IGGY** (Sahil-linked): Binance sent exactly **3.49 SOL to two wallets 2 min pre-launch**; within 25s they bought **30% of supply**; sold all 238M 13 min later; pair took 1,055 SOL in 35 min ([Bitquery](https://bitquery.io/investigations/sahil-arora-ansem-payment-receipts)).
- **Paid-celebrity mechanics (Bubblemaps):** >40 addresses, typically **25–40% of each coin's supply** per launch, sold into the celebrity-post spike, proceeds to CEXs ([GetBlock](https://getblock.net/en/news/bubblemaps-analysts-accuse-creator-of-celebrity-meme-tokens-of-fraud)). Bubblemaps' $30M profit figure was **corrected to ~$5M** (ZachXBT: a "personal wallet" was a **Poloniex hot wallet**) ([BeInCrypto](https://beincrypto.com/individual-made-millions-celebrity-meme-coin/)).
- **The Ansem-payment claim is contradicted on-chain:** the 129.5 SOL "receipt" traces to a Binance deposit account 99% funded by Sahil's own wallets; zero transfers exist between Sahil's wallets and the claimed Ansem wallets ([Bitquery](https://bitquery.io/investigations/sahil-arora-ansem-payment-receipts)). Intra-exchange transfers remain unknowable — only Binance records could settle it.
- **TRACE on MOTHER:** `EARLY_BUNDLE` misses (20% via deployer *transfers*, not ≥5 pool buys ≤10s); `SHARED_FUNDER` unknowable/miss on fake IGGY (Binance hot wallet = shared service, excluded — but the synchrony, identical 3.49 SOL two minutes pre-launch, is the real tell and TRACE discards it); `CONCENTRATION` likely misses at launch (largest shown 12.75% <20%, 20% spread over cluster); `COORDINATED_EXIT` misses fake IGGY on count (2 wallets, despite −88% in 1h).

### Case E3 — TREMP / Doland Tremp (control case — early creator sale, community takeover) — Complex

- Mint `FU1q8vJpZNUrmqsciSjp8bAKKidGsLmouB8CBdf8TKQv` (multiple look-alike TREMP mints exist). ~20k holders, $22M mcap by 21 Mar 2024 ([CoinDesk](https://www.coindesk.com/markets/2024/03/21/meet-the-woman-behind-solana-hit-meme-coin-doland-tremp)); Kraken May 2024: $63.9M mcap, ~26,600 holders. Only documented insider fact: **original creator abandoned and sold early; community took over** ([CoinDesk](https://www.coindesk.com/markets/2024/03/21/meet-the-woman-behind-solana-hit-meme-coin-doland-tremp)). No published insider %/sniper/KOL data — TRACE signals are "unknowable" here, and its slow decay (top-10 56.6% by Dec 2026) fires `CONCENTRATION` only years later. **Lesson: anon creator + early sell ≠ rug; 26k holders and months at $10M+ scale separate TREMP from E1/E2 despite identical surface features.**

### Cross-cutting mechanics (fleet E, sourced)

- **Same-block sniping is base-rate normal:** Pine Analytics — >50% of pump.fun tokens sniped in creation block; high-confidence subset (deployer-funded + same-block): 15,000+ tokens, 4,600+ wallets, >15,000 SOL profit, **87% success**, 55% exit <1 min ([PANews/Pine](https://panews.io/articles/416583xr)). Funding link is the discriminator, not sniping itself.
- **Paid KOLs:** ZachXBT leak (Sep 2025) — one campaign spreadsheet: **200+ influencers contacted, 160+ accepted, <5 disclosed**, $50–$60,000/post ([The Block](https://www.theblock.co/news/business/2025-09-01-zachxbt-says-over-100-crypto-influencers-accepted-promo-deals-without-disclosing-paid-ads-368956)). A price sheet proves quoted payments, not that every named KOL was paid. Promo payments usually land in *aged* wallets — TRACE's first-inbound-SOL trace will almost never surface them.
- **Wash scale:** Bitquery 6-chain test flagged Solana $117.7B = **58.4% of indexed Solana volume** as not-real (heuristic upper bound) ([Bitquery](https://bitquery.io/investigations/crypto-wash-trading-six-chains)); flip-hour study: 339 tokens with >$20k volume in first 3h from ≤4 wallets, **0** later attracted >200 real traders ([Bitquery](https://bitquery.io/investigations/wash-trading-flip-hour)).

### Case E4 — Distributed round-trip wash fleets (OpenLie / JFDS / Raydium CLMM factory, 2026)

- **OpenLie** (`FHMpPNaPxQJcyCJBYF7LddH9up2wDPnoGUdi1H6CFcZ6`): $532k reported volume/12h from **233 wallets / 40,523 trades** (174 trades/wallet, avg $13.14); **96% of wallets bought AND sold**; top-10 round-trip ratio 0.95–1.00. One funder seeded **≥200 bots with exactly 0.5 SOL each in 52 seconds** ([Bitquery](https://bitquery.io/blog/solana-volume-numbers-are-a-lie)).
- **JFDS:** funder laundered through **27 ephemeral intermediates** (one-hop root invisible). **S&P500:** aged funder, 0.08 SOL micro-funding, price-pinning.
- **Raydium CLMM fake-major factory:** one wallet = **22.7% of all Raydium CLMM volume** ($1.40B) across 438 pools; median buy→sell **20s**; exemplar pool displays **$579M liquidity on $19.27 USDC** actual quote balance ([Bitquery](https://bitquery.io/investigations/raydium-clmm-wash-bot-fake-majors)).
- **TRACE:** `WASH_PATTERN` misses OpenLie *by construction* (233 near-equal bots ⇒ top-3 ≈1–3%, not >40%); `SHARED_FUNDER` likely misses (round-trip bots are flat — not holders/top-PnL, so never in the ≤10 traced set; JFDS needs 2 hops); `FRESH_FUNDED` misses (funded 6 days before trading). Plausible TRACE score on OpenLie today: **<40 — not flagged**. No current signal measures round-trip matching (buy≈sell $, median hold seconds) — the defining feature.

### New tripwires demanded by fleet E (all keep observed/inferred split)

| # | Rule (data + threshold) | Catches | False positives |
|---|---|---|---|
| 1 | **GENESIS_ALLOCATION:** creator buys/receives >20% supply in creation tx, or sends >20% to non-pool wallets ≤60s (extend ≤24h pre-announcement) | ANSEM 79.2% buy + 65% gift ≤37s | Disclosed team treasury/vesting |
| 2 | **TRANSFER_INSIDER:** wallet receives >1% supply by *transfer* from deployer before first creator/celebrity post | MOTHER JEEt 12.75% pre-post | OTC/MM loans — timing is the inference |
| 3 | **FUNDED_SAME_BLOCK:** ≥1 same-block buyer directly funded by deployer pre-mint (weighted alone); keeps ≥5-unfunded rule | Pine textbook cases; fake IGGY | Public pre-signed snipers — funding link required |
| 4 | **EXCHANGE_SYNCHRONY (observed-only):** ≥3 wallets, same exchange hot wallet, identical SOL ±1%, ≤60s apart, ≤10 min pre-launch. Never label funder as controller | Fake IGGY pattern (2×3.49 SOL variant) | Exchange withdrawal batching |
| 5 | **PROMO_PAYMENT:** >$500 SOL/USDC to a labelled KOL wallet from unseen non-exchange sender ≤72h before its first post; + sells >50% ≤7d after post → escalate | ZachXBT-sheet pattern | Legit marketing retainers; disclosure flag separates |
| 6 | **KOL_BUY_THEN_POST:** labelled KOL buys >0.5%/>$10k ≤24h before post, sells >50% ≤7d after; escalate only on ≥3-launch repeats or #5 link | Undisclosed pump calls | Genuine early calls |
| 7 | **ROUND_TRIP_WASH:** per wallet ≥5 buys & ≥5 sells, \|buy−sell\|/max <10%, median hold <5 min; flag if >30% of volume or >50% wallets both-sides | OpenLie (96% both-sides), Raydium (20s median) | Legit MM/scalpers — add trades/trader & flat-holder-growth conditions |
| 8 | **DISTRIBUTED_WASH:** trades/trader >20 (full history) + unique-trader growth <5%/day | OpenLie (174/trader) | Far-tail threshold; 300-trade window understates — report window |
| 9 | **FUNDING_BURST:** one funder → ≥10 wallets ≤60s, identical ±5%, recipients trade the mint ≤7d (reverse-lookup; TRACE traces forward only today) | OpenLie 200×0.5 SOL/52s | Airdrops/payouts — require same-mint trading |
| 10 | **RECIPIENT_EXIT:** ≥3 recipients of same *token* transferor sell ≤24h after receipt; cluster key = token source, not SOL funder | ANSEM nine ($1.18M day-1), MOTHER JEEt→7 | Airdrop farmers — weight by recipient size + pre-announcement timing |
| 11 | **SINGLE_WHALE_EXIT:** 1 wallet sells >5% supply or >$100k <1h with >30% drop (observed-only variant of `COORDINATED_EXIT`) | ANSEM Nov drain (−57%/<1h) | Hacks/legit whale exits — cause stays unresolved |
| 12 | **SEED_PARK_SWITCH:** age 48–120h with prior volume <$100/day & <25 wallets, then >200 new wallets/hour or >100× hourly volume | RTM/SHIBU flip cohort; ANSEM dormant shape | Legit announcements — require zero on-chain ramp |
| 13 | **TWO_HOP_FUNDING (escalation only):** for wallets flagged by #7, common 2-hop ancestor ≥80% or 5–7-hop relay chain as obfuscation marker | JFDS (27 intermediates), Pine relays | Shared services — keep 1-hop primary |

**Doctrine from these cases:** sniping alone is base-rate noise (>50% same-block); exchange hot wallets must never be named controllers (Bubblemaps' Poloniex error inflated Sahil profits ~6×); transfer-recipients are invisible to buy-only signals — hence rules keyed on *token transfers* where cases demand it.

---

## 8. Cross-case taxonomy: complex → extra complex

Cases span five axes; complexity is how many layers are deliberately obscured:

| Axis | Simple end | Obscured end |
|---|---|---|
| Allocation | Market buys in first minutes | Pre-pool deployer *transfers* + presale wallets (MOTHER, MELANIA, CIF, ANSEM genesis) |
| Funding | One visible funder wallet | Exchange hot wallets → multi-hop → CCTP cross-chain (WOLF 17 hops/5 chains; LIBRA/MELANIA EVM hub) |
| Exit | One 10-min cluster dump | Slow-drip sells (WAP 3%/12h), one-sided LP extraction (LIBRA $87M/1h, no selling), fee extraction (TRUMP ~$100M), delayed day-70 treasury outflow (MELANIA) |
| Promotion | None/organic | Paid KOLs undisclosed (ZachXBT leak: 160+ accepted, <5 disclosed), celebrity post as the sell-into event (JASON, DADDY), political post 3 min after mint (LIBRA) |
| Identity | Creator wallet obvious | Attribution disputed by design (NEIRO triple-token confusion, Sahil/Poloniex error, Naseem "leak not insider", Davis↔0xcEA convergence) |

**Complex** (single layer, visible in one data view): generic hand-opened LP pull (99% emptied by opener, median 12 min — Bitquery); JASON (clusters dump post-tweet); Catwifhat Rug #1/#2 mechanisms; SLERF (mechanism simple, classification hard); TREMP as control (creator sold early, community takeover — *not* a rug; identical surface features).

**Very complex** (multiple coordinated layers): DADDY (40% promoter stake + Binance pre-promo cluster + selling dev, promoter himself burned honestly); MOTHER (deployer-transfer distribution + split-then-sell + MM loan denial layer); $ZACHXBT (gifted supply → own LP position → contested withdrawal); NEIRO (identity confusion across 3 tokens/2 chains); WAP (15→100 redistribution in 4h + drip exit + CEX funder); AVA (dual-exchange funding, 23 wallets, 13-month revelation lag); HAWK (8-day pre-mint, foundation layer, repeat-sniper profit); TRUMP official (locked 80% allocation + fee extraction vs unaffiliated $109M sniper — must not conflate).

**Extra complex** (obfuscation across layers): LIBRA (82% cluster + CCTP self-snipes + one-sided LP extraction + political promo + refunded backer); MELANIA (presale dump + 4-hop/CCTP/FixedFloat creator trail + day-70 treasury extraction); WOLF (17 addresses, 5 cross-chain transfers, months pre-funded, 82% cluster); YZY (pre-seeded dormant pool + test txns + two independent multi-hop sniper clusters incl. repeat offenders from TRUMP/LIBRA); ANSEM (79.2% genesis *transfer* allocation, 11-day dormancy, namesake claim as demand event, airdrop-recipient exits); Sahil celebrity complex (fake-token snipe + presale + exchange-internal "payment" that on-chain evidence contradicts); Raydium CLMM fake-major factory (438 pools, $579M displayed liquidity on $19 actual).

**The median rug is faster than any watcher:** ≥80% below peak within 1 minute in 65.4% of Anceta's rugged set; dev first sale <1 min on 65% of launches (Bitquery); only 5.9% of rugs are LP pulls — **87.4% are insider sell-offs**. Any detection that needs a human-scale cycle is post-mortem; the durable evidence is genesis/block-0/funding data captured at discovery.

## 9. Master data-point list (what to measure)

Grouped by when they're knowable. ⭐ = TRACE ingests/stores today; ○ = not ingested (the gaps).

**Genesis (at mint/pool creation)**
- ⭐ pool address/type, `poolCreatedAt`, reserve/price/volume snapshot
- ○ `firstMintAt` + mint-creation slot (HAWK: mint 8d pre-pool; LIBRA: 24 min pre-pool)
- ○ creator/deployer wallet (create-tx signer) + creator's own genesis take (% supply in creation tx)
- ○ pre-pool holder snapshot (who held ≥1% *before* the pool opened — presale wallets)
- ○ deployer→wallet token transfers in first 24h (allocation graph, not trades)
- ○ pool type label: bonding curve / canonical graduation (LP burned) / user-created (LP held) / CLMM-DLMM
- ○ launch fee config (anti-sniper fees >5% that later drop)
- ○ published tokenomics vs on-chain allocation (mismatch >20pp); "no tokenomics disclosed" flag
- ○ vesting/lock status + unlock schedule per large holder (locked ≠ liquid insider)

**Funding (per wallet, TRACE traces ≤10 today)**
- ⭐ immediate funder + amount + timestamp (RPC fallback, cached)
- ○ funder *label/type* at scale (exchange hot wallet vs EOA vs bridge program vs bundler)
- ○ timing/amount synchrony (identical SOL ±1%, ≤60s apart, ≤10 min pre-launch) — the AVA/WAP/fake-IGGY discriminator
- ○ prior activity (zero-history wallet?) and wallet age at first buy
- ○ 2-hop funder + bridge credits (CCTP mint events ← EVM source) + shared CEX *deposit* addresses
- ○ reverse fan-out counts (one funder → N first-buyers; N≥10 bursts)

**Trading / transfers (first minutes matter most)**
- ⭐ pool trades last 300/24h (≤900 paged) — ○ oldest-page (`trades/range`) so block-0 survives
- ○ slot + position-in-block for launch buys (block-0 / Jito positions 1–4) and same-tx co-signers
- ○ first-buy anchoring to *three* epochs: mint time, pool creation, promoter-post time (60s announcement window)
- ○ SPL token transfers (distributions, splits, redistributions) — invisible in trade feeds
- ○ remove-liquidity / close-position events with signer + amounts per side (LIBRA, ZACHXBT exits were not sells)
- ○ fee accruals to creator/pool wallets (TRUMP ~$100M/2wk; LIBRA >$25M fees/1h)
- ○ per-wallet round-trip profile (buys≈sells $, median hold seconds, trades/trader)

**Concentration / control**
- ⭐ top-40 holders raw % (lower bound)
- ○ merged-cluster concentration (holders merged by funder/transfer graph before testing)
- ○ LP concentration + custody (LP-mint holders, burned/locked %, locker expiry, LP holder = creator?)
- ○ float ratio (public float vs headline supply; vesting/locked share)

**Actor history**
- ○ creator history (launches/day, prior rug-pattern tokens: 46.9% vs 12.8%)
- ○ repeat-sniper history (≥$1M profit within 1h of a prior flagged launch; Naseem DAVIS networks recur)
- ○ labelled-wallet registries (KOLs — with Poloniex-hot-wallet-style label errors documented as a risk)

**Off-chain**
- ○ promoter/celebrity post timestamps (the demand event insiders sell into; anchor for pre-promo accumulation)
- ○ paid-promotion evidence (payments to labelled KOL wallets ≤72h pre-post; disclosure flag)
- ○ pre-announcement probes (buy attempts/test txns against mint/pool before the post)

## 10. Tripwire catalog and verdict on the current signals

**Verdict in one line:** the current 8 signals are calibrated to an invented archetype (visible bundle buys → shared SOL funder → 10-min cluster dump). Real rugs allocate by transfer, fund through exchanges/bridges, exit by drip/LP-extraction/fees, and time to a promotion post. The two highest-weighted signals (`SHARED_FUNDER` 25, `COORDINATED_EXIT` 25) are the two that structurally miss most documented cases; the one reliable signal (`CONCENTRATION` 15) is underweighted and unmerged.

| Current signal | Across 15+ cases | Verdict |
|---|---|---|
| `CONCENTRATION` (15) | **Fires** on LIBRA/MELANIA/HAWK/DADDY/YZY/TRUMP/ANSEM/WOLF — every celebrity case. Misses raw-flat bundles (WAP/AVA pre-merge) and small-flow dev cohorts (NEIRO 9.75%) | **Keep + fix:** test *merged* clusters, split locked-vs-liquid, report float-adjusted, raise weight |
| `EARLY_BUNDLE` (20) | Misses: transfer allocations (MOTHER/CIF/ANSEM), graduated tokens (all launch buys pre-date AMM `poolCreatedAt` and are hard-filtered out), anti-sniper-delayed buys (HAWK), single-wallet genesis (ANSEM), announcement-anchored snipes days after pool creation (YZY) | **Re-anchor:** mint slot + announcement time, 60s window, block-0 positions; add count≤2-but-funded-by-deployer variant |
| `SHARED_FUNDER` (25) | Misses exactly the documented norm: Binance/Bitget-funded clusters (DADDY/AVA/WAP/fake-IGGY — excluded by TRACE's own ≥15×/label rules), CCTP/multi-hop (LIBRA/WOLF/YZY), bundler fee-payers. Fires mainly on naive clusters | **Replace exclusion with pattern version:** `EXCHANGE_FUNDED_FRESH_CLUSTER` (label+timing+amount synchrony), `FANOUT_FUNDER` reporting, bridge-credit edges, 2-hop escalation for flagged wallets only |
| `FRESH_FUNDED` (10) | Defeated by design: months-ahead pre-funding (WOLF), aged wallets (fake IGGY), 6-day-old bot fleets (OpenLie) | Keep as weak component; add amount/timing synchrony features instead of binary <24h |
| `COORDINATED_EXIT` (25) | Misses: LP-extraction exits (LIBRA/MELANIA/$ZACHXBT — not sells), drip exits (WAP/NEIRO), gradual bleeds (HAWK), single-wallet exits (ANSEM Nov, fake IGGY 2 wallets), exits on non-top pools (MELANIA day-70) | **Split into variants:** `SINGLE_WHALE_EXIT`, `SLOW_DRIP_EXIT`, `RECIPIENT_EXIT` (token-source clusters), `LP_EXTRACTION` (remove-liquidity events) |
| `LIQUIDITY_DRAIN` (20) | Fires post-hoc on real pulls (≥90%, median 12 min — usually already drained at first snapshot). **False-infers "pulled"** on sell-driven crashes into burned-LP pools (HAWK, all graduations). Misses wrong-pool extraction | **Guard + split:** pool-type guard (never infer pull on canonical/bonding pools), quote-side reserve + LP-supply joint test, velocity tiers, migration suppression, track *all* pools per mint |
| `PNL_SKEW` (15) | Precondition (shared SOL funder) hides the strongest evidence: YZY 11 wallets ≈30% of profit, TRUMP cluster $109M, NEIRO dev $2.85–5.7M — none funder-clustered at 1 hop | **Make standalone:** `PROFIT_CONCENTRATION` (top-10 PnL share + early-buy share, no funder precondition) + `REPEAT_SNIPER_HISTORY` |
| `WASH_PATTERN` (10) | Misses distributed fleets *by construction* (OpenLie 233 bots ⇒ top-3 ≈1–3%). Fires only on single-wallet-per-pool wash (Raydium factory) | **Replace:** `ROUND_TRIP_WASH` (buy≈sell, median hold <5min), `DISTRIBUTED_WASH` (trades/trader >20), `FUNDING_BURST` (reverse fan-out) |

**New tripwires the fleet demands (consolidated, priority order):**
1. `GENESIS_ALLOCATION` / `MINT_TIME_ALLOCATION` — creator take in creation tx >20%, or ≥5% transfers to ≥2 wallets ≤1h from mint (ANSEM, CIF, MOTHER).
2. `LP_EXTRACTION` + `LP_REMOVE_EVENT_INGEST` — quote-side removal ≥25%/>$1M ≤1h by creator/cluster, one-sided pool adds while removing elsewhere (LIBRA, MELANIA, $ZACHXBT).
3. `LP_CUSTODY_*` suite — unlocked single-EOA custody, burn/lock fraction, holder=creator, lock expiry (pre-rug; CIF 92%).
4. `PRESALE_DUMP` / `DEPLOYER_TRANSFER_PRE_ANNOUNCE` — pre-pool ≥1% holders selling >50% ≤1h after open; deployer transfers >5% pre-post (§7 E2, A3, B2).
5. `ANNOUNCEMENT_ANCHORED_EARLY_BUY` + `BLOCK0_BUNDLE` + `PRE_KNOWLEDGE_PROBES` (YZY, TRUMP, AVA).
6. `MERGED_CONCENTRATION` (WAP, AVA, WOLF; +24pp MELT effect).
7. `PROFIT_CONCENTRATION` standalone + `REPEAT_SNIPER_HISTORY` + `CREATOR_HISTORY` (YZY, TRUMP, NEIRO dev).
8. `ROUND_TRIP_WASH` / `DISTRIBUTED_WASH` / `FUNDING_BURST` (OpenLie, Raydium factory).
9. `SLOW_DRIP_EXIT` / `SINGLE_WHALE_EXIT` / `RECIPIENT_EXIT` / `SPLIT_CLUSTER_PNL`.
10. `EXIT_IMPOSSIBILITY` velocity tiers + `CADENCE_ESCALATION` for young unlocked pools + `MIGRATION_SUPPRESSION` (fleet D).
11. `FEE_EXTRACTION` (>$10M/14d to creator fee wallets) + fee-anomaly (>$25M fees/1h LIBRA).
12. `CROSS_LAUNCH_OPERATOR` + `DELAYED_TREASURY_OUTFLOW` (0xcEA LIBRA↔MELANIA; MELANIA day-70).
13. Off-chain (needs new inputs, likely v2): `PROMO_TIMING`, `PRE_PROMO_ACCUMULATION`, `PROMO_PAYMENT`, `KOL_BUY_THEN_POST`, `TOKENOMICS_MISMATCH`, `FLOAT_RATIO` reporting.

**False-positive doctrine (all fleets agree):** sniping is base-rate normal (>50% same-block); exchange hot wallets must never be named controllers (Poloniex error inflated one estimate ~6×); LP burns lock (safe) vs LP pulls steal — distinguished only by destination+mint; locked vesting ≠ liquid insider holdings; whales who lose exist (YZY −$500k wallet); market makers legitimately pre-funded (DWF/Wintermute). Every new rule keeps TRACE's observed/inferred split and states denominator + snapshot time + pool inclusion (LIBRA profit estimates span $87–113M by scope alone).

## 11. Prioritized changes to TRACE

Honest summary: the skeleton (evidence-required findings, raw storage, agent trace, watcher) is sound; the *detection model* was calibrated to an invented archetype. The fixes below are ordered by (cases caught × feasibility in the remaining days).

**P0 — pure-code on data already ingested (do first):**
1. `ROUND_TRIP_WASH` + `DISTRIBUTED_WASH` from existing trades (per-wallet buy/sell matching, median hold, trades/trader) — replaces `WASH_PATTERN`'s top-3 test; catches OpenLie-class fleets TRACE currently scores <40.
2. `SLOW_DRIP_EXIT` + `SINGLE_WHALE_EXIT` variants of `COORDINATED_EXIT` (multi-window cumulative sells; 1-wallet >5% supply/>$100k <1h with >30% drop, observed-only).
3. `PROFIT_CONCENTRATION` standalone (top-10 realized-PnL share of positive PnL + share from first-10-min buyers over *announcement/mint-anchored* windows as available) — drop the funder precondition from `PNL_SKEW`.
4. Pool-type guard for `LIQUIDITY_DRAIN`: never infer "pulled" on bonding-curve/canonical burned-LP pools; compare SOL-side reserve; reword inference to observed reserve fall + labelled hypothesis only where LP custody is creator-held.
5. `FANOUT_FUNDER` reporting: when a frequent/exchange funder is excluded from `SHARED_FUNDER`, emit it as its own observed finding with wallet count (quantifies what exclusion hides — AVA/WAP).
6. Statement discipline: every finding states denominator, snapshot time, pool included/excluded, cluster definition (LIBRA $87–113M lesson).

**P1 — small ingestion additions (RPC, no new providers):**
7. Mint-anchored epochs: `firstMintAt` + creator wallet (mint-creation tx via signatures-for-mint) → re-anchor `EARLY_BUNDLE` to mint slot *and* keep pool window; `MINT_AGE + PREPOOL_CONCENTRATION` alert (HAWK 8d, LIBRA 24m).
8. Genesis allocation: creator's creation-tx take + deployer transfers ≤1h (`GENESIS_ALLOCATION`, `MINT_TIME_ALLOCATION`, `DEPLOYER_TRANSFER_*`) from token-transfer history of creator/top holders.
9. LP custody at discovery (`LP_CUSTODY_UNLOCKED`, burn/lock fraction, holder=creator) + remove-liquidity event ingest for the top pool (`LP_EXTRACTION`, `LP_REMOVE_EVENT_INGEST`) — the only pre-rug LP defense; median pull is 7–23 min.
10. Cadence escalation: young (<1h) unlocked-LP pools polled 30–60s for the first hour (vault balances); reserve-velocity tiers + migration suppression.
11. `CREATOR_HISTORY` (creator's prior pump.fun launches via its signature history) + `REPEAT_SNIPER` watchlist seed (wallets with ≥$1M profit ≤1h into prior flagged launches — observed label only).
12. Raise funding-trace budget for *funding-only* fetch of top-40 holders (merged concentration needs it) while keeping deep-trace ≤10.

**P2 — needs Analyst-tier data or new inputs (document as blind spots unless time):**
13. Oldest-first trades (`trades/range`) so block-0 evidence survives active pools.
14. Two-hop + CCTP-bridge funding edges and shared-deposit clustering — only as escalation for wallets already flagged (cost-bounded); WOLF-class cases stay honestly "unknowable" at 1 hop.
15. Off-chain layer: promoter-post timestamps (manual/API), KOL label registry + payment detection, published-tokenomics capture — the input several celebrity cases turn on; without it, mark promotion-timing tripwires unknowable rather than faking them.

**Re-weighting direction:** demote `SHARED_FUNDER`/`COORDINATED_EXIT` as currently defined; promote merged concentration, genesis allocation, LP custody/extraction, and standalone profit concentration. Keep the ≥40 feed threshold only after recalibrating on these cases plus healthy controls (TREMP-style survivors, legit graduations) — the next research step after implementing P0/P1.

---

## 12. Live calibration run (11 Dec 2026, CoinGecko key wired)

First live investigations against the updated code (P0 implemented same day, see below). Case IDs in DB: ANSEM `a4d41998…`, TREMP `5c26b3a6…`.

**Plan-tier observations (this key):** `top_traders?traders=max` returned 50 ✓; `top_holders?holders=max` returned **10** (docs say max 40 on Solana — observed cap on this key/plan is 10, so concentration is a 10-holder lower bound here); trades cursor pagination worked (**904 trades** ingested for ANSEM across 3 pages); top-holders/traders/OHLCV all OK. Tool calls per run: 9 (budget 15), all logged.

**Top-holders address question — RESOLVED:** CoinGecko holder `address` values are **owner wallets** (System-Program-owned accounts), except pool accounts which appear with label `LP` and the AMM program as owner. Verified live on ANSEM: #1 holder (`7oU9nR9V…`, 49.23%) is a system-owned wallet — on-chain evidence favours Bitquery's "holding wallet" reading over Dune's "pool reserve" for that address. TRACE now excludes the top pool, *all* known pools for the mint, and any `LP`-labelled row from concentration.

**$ANSEM (documented rug-pattern case) → score 15, only `CONCENTRATION`.** Measured: top-9 non-pool holders 57.6%, largest 49.2%. Everything else missed, exactly as fleet E predicted (genesis allocation by transfer, 1-wallet creation buy, token-transfer funding links, bot-dominated PnL). Exit panel modelled correctly (pumpswap, $500→$497, $10k→$9,665). Healthily, no false wash fire on 904 real trades.

**TREMP (control) → score 0, no hits.** 20 fetched trades (thin pool), rank-1 holder is the LP pool (excluded), remaining concentration below thresholds, wash guards (≥50-trade minimum for round-trip) correctly silent. Correct `closed_no_pattern`.

**Bug found by calibration:** for wallets with >6,000 signatures the RPC funding trace hit its page cap and labelled a *later* inbound transfer as the first funder (and cached it permanently). Fixed same day: truncated histories now report funder **unknown** with a `truncated_history` raw record; the mislabelled cached rows were cleared and the case re-run verified. Fresh wallets (the watcher target) have short histories and are unaffected.

**Funding coverage honesty:** on these two aged tokens only 2/117 traced wallets have a resolved funder — the rest are heavy-history truncations, no-inbound-SOL wallets, or public-RPC **429s** (recorded per-wallet in the trace, never cached, retried next run; first ANSEM run took 86s of RPC tracing). A private RPC URL (e.g. Helius RPC endpoint) would materially improve coverage; fresh-pool cases should fare far better than these aged ones.

**P0 implemented and smoke-verified** (`api/scripts/smoke-signals.ts`, 2 scenarios): `ROUND_TRIP_WASH` + `DISTRIBUTED_WASH` replacing the top-3-only test (top-3 kept behind a ≥100-trade guard), `PROFIT_CONCENTRATION` standalone, `SINGLE_WHALE_EXIT`, `SLOW_DRIP_EXIT`, `FANOUT_FUNDER` (excluded shared-service funders now reported instead of silently dropped), pool-type guard on `LIQUIDITY_DRAIN` inference, LP/other-pool holder exclusion. New weights: PROFIT_CONCENTRATION 15, SINGLE_WHALE_EXIT 15, SLOW_DRIP_EXIT 15, FANOUT_FUNDER 5. P1 items (mint-anchored epochs, genesis allocation, LP custody/events, cadence escalation, creator history) remain scheduled — ANSEM's 15 confirms why: the damaging allocation was a creation-tx transfer no current signal ingests.
