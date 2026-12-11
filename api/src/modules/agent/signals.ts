import { isLikelySharedService } from '../providers/funding.js';

/**
 * Deterministic detection signals (build-scope § Detection signals).
 * Pure functions over already-fetched data — code counts, never guesses.
 * Each triggered signal yields observed text (fact) + inferred text
 * (hypothesis), stored as two finding rows sharing one code/evidence set.
 * Thresholds/weights are starting values to calibrate on 5–10 known tokens.
 */

export const SIGNAL_WEIGHTS: Record<string, number> = {
  SHARED_FUNDER: 25,
  COORDINATED_EXIT: 25,
  EARLY_BUNDLE: 20,
  LIQUIDITY_DRAIN: 20,
  CONCENTRATION: 15,
  PNL_SKEW: 15,
  PROFIT_CONCENTRATION: 15,
  SINGLE_WHALE_EXIT: 15,
  SLOW_DRIP_EXIT: 15,
  FRESH_FUNDED: 10,
  WASH_PATTERN: 10,
  FANOUT_FUNDER: 5,
};

export interface EvidenceRef {
  type: string; // trade | wallet | pool | trader | funding
  ref: string;
  url?: string;
  snapshot?: unknown;
}

export interface SignalHit {
  code: string;
  severity: 'info' | 'warning' | 'critical';
  observed: string;
  inference: string;
  evidence: EvidenceRef[];
}

export interface SignalInput {
  mint: string;
  poolAddress: string;
  poolCreatedAt: Date | null;
  trades: {
    wallet: string; kind: string; volumeUsd: number | null;
    blockTime: Date; txHash: string; id?: string;
  }[];
  holders: { wallet: string; pctSupply: number | null; valueUsd?: number | null; label?: string | null }[]; // non-pool, sorted desc
  traders: { wallet: string; realizedPnlUsd: number | null; totalBuyUsd?: number | null }[];
  funding: Map<string, { fundedBy: string | null; funderLabel?: string | null; fundedAt: Date | null; fundedAmountSol?: number | null }>;
  snapshots: { takenAt: Date; reserveUsd: number | null; priceUsd?: number | null }[];
  /** Top-pool DEX id (pool-type guard for LIQUIDITY_DRAIN inference). */
  dex?: string | null;
  candles: { timestamp: number; close: number }[];
  /** Funders funding >=15 wallets in our DB overall — likely a shared service. */
  frequentFunders?: Set<string>;
  earlyBuyers?: string[];
}

export const solscanTx = (h: string) => `https://solscan.io/tx/${h}`;
export const solscanAcct = (a: string) => `https://solscan.io/account/${a}`;
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

function firstBuyByWallet(trades: SignalInput['trades']) {
  const m = new Map<string, SignalInput['trades'][number]>();
  for (const t of [...trades].sort((a, b) => +a.blockTime - +b.blockTime)) {
    if (t.kind === 'buy' && !m.has(t.wallet)) m.set(t.wallet, t);
  }
  return m;
}

export function funderClusters(
  input: SignalInput,
  wallets: string[],
): { funder: string; wallets: string[] }[] {
  const byFunder = new Map<string, string[]>();
  for (const w of wallets) {
    const f = input.funding.get(w);
    if (!f?.fundedBy) continue;
    if (input.frequentFunders?.has(f.fundedBy)) continue;
    if (isLikelySharedService(f.funderLabel)) continue;
    byFunder.set(f.fundedBy, [...(byFunder.get(f.fundedBy) ?? []), w]);
  }
  return [...byFunder.entries()]
    .filter(([, ws]) => ws.length >= 3)
    .map(([funder, ws]) => ({ funder, wallets: ws }))
    .sort((a, b) => b.wallets.length - a.wallets.length);
}

export function runSignals(input: SignalInput): SignalHit[] {
  const hits: SignalHit[] = [];
  const firstBuys = firstBuyByWallet(input.trades);
  const earlyBuyers =
    input.earlyBuyers ??
    (input.poolCreatedAt
      ? [...firstBuys.entries()]
          .filter(([, t]) => +t.blockTime - +input.poolCreatedAt! <= 10_000 && +t.blockTime >= +input.poolCreatedAt!)
          .map(([w]) => w)
      : []);

  // EARLY_BUNDLE
  if (input.poolCreatedAt && earlyBuyers.length >= 5) {
    const ev: EvidenceRef[] = earlyBuyers.slice(0, 12).map((w) => {
      const t = firstBuys.get(w);
      return {
        type: 'trade', ref: t?.txHash ?? w,
        url: t?.txHash ? solscanTx(t.txHash) : solscanAcct(w),
        snapshot: t ? { wallet: w, txHash: t.txHash, blockTime: t.blockTime, kind: t.kind, volumeUsd: t.volumeUsd } : { wallet: w },
      };
    });
    hits.push({
      code: 'EARLY_BUNDLE', severity: 'warning',
      observed: `${earlyBuyers.length} distinct wallets bought within 10 seconds of pool creation (${earlyBuyers.slice(0, 6).map(short).join(', ')}${earlyBuyers.length > 6 ? ', …' : ''}).`,
      inference: 'Possible coordination among the first buyers.',
      evidence: ev,
    });
  }

  const tracedUniverse = [...new Set([...earlyBuyers, ...input.holders.map((h) => h.wallet), ...input.traders.map((t) => t.wallet)])];
  const clusters = funderClusters(input, tracedUniverse);

  // SHARED_FUNDER (one hit per cluster of >=3)
  for (const c of clusters) {
    const ev: EvidenceRef[] = c.wallets.map((w) => {
      const f = input.funding.get(w);
      return {
        type: 'funding', ref: w, url: solscanAcct(w),
        snapshot: { wallet: w, fundedBy: c.funder, fundedAt: f?.fundedAt ?? null, fundedAmountSol: f?.fundedAmountSol ?? null },
      } as EvidenceRef;
    });
    ev.push({ type: 'wallet', ref: c.funder, url: solscanAcct(c.funder), snapshot: { role: 'funder' } });
    hits.push({
      code: 'SHARED_FUNDER', severity: 'critical',
      observed: `${c.wallets.length} wallets (${c.wallets.slice(0, 6).map(short).join(', ')}) were first funded by the same address ${short(c.funder)}.`,
      inference: 'Possible common control of these wallets. Funding shows the immediate funder only, not an ultimate owner.',
      evidence: ev,
    });
  }

  // FRESH_FUNDED
  {
    const fresh: { wallet: string; fundedAt: Date; firstBuy: Date; txHash?: string }[] = [];
    for (const w of earlyBuyers) {
      const f = input.funding.get(w);
      const t = firstBuys.get(w);
      if (f?.fundedAt && t) {
        const gapH = (+t.blockTime - +f.fundedAt) / 3_600_000;
        if (gapH >= 0 && gapH < 24) fresh.push({ wallet: w, fundedAt: f.fundedAt, firstBuy: t.blockTime, txHash: t.txHash });
      }
    }
    if (fresh.length >= 2) {
      hits.push({
        code: 'FRESH_FUNDED', severity: 'warning',
        observed: `${fresh.length} early-buyer wallets received their first funding less than 24 hours before their first buy.`,
        inference: 'Throwaway wallets prepared shortly before launch.',
        evidence: fresh.slice(0, 10).flatMap((f) => [
          { type: 'funding' as const, ref: f.wallet, url: solscanAcct(f.wallet), snapshot: { wallet: f.wallet, fundedAt: f.fundedAt, firstBuy: f.firstBuy } },
          ...(f.txHash ? [{ type: 'trade' as const, ref: f.txHash, url: solscanTx(f.txHash), snapshot: { wallet: f.wallet, txHash: f.txHash, blockTime: f.firstBuy } }] : []),
        ]),
      });
    }
  }

  // CONCENTRATION (holders already exclude the pool)
  {
    const top10 = input.holders.slice(0, 10);
    const sum = top10.reduce((s, h) => s + (h.pctSupply ?? 0), 0);
    const max = top10[0]?.pctSupply ?? 0;
    if ((sum > 50 && top10.length) || max > 20) {
      hits.push({
        code: 'CONCENTRATION', severity: max > 20 ? 'critical' : 'warning',
        observed: `Top ${top10.length} non-pool holders hold ${sum.toFixed(1)}% of supply${max > 20 ? `; largest holder ${top10[0].wallet.slice(0, 6)}… holds ${max.toFixed(1)}%` : ''} (top-holders list caps at 40 on Solana, so this is a lower bound).`,
        inference: 'Insider-style allocation concentrated in few wallets.',
        evidence: top10.slice(0, 10).map((h) => ({
          type: 'wallet' as const, ref: h.wallet, url: solscanAcct(h.wallet),
          snapshot: { wallet: h.wallet, pctSupply: h.pctSupply, valueUsd: h.valueUsd ?? null, label: h.label ?? null },
        })),
      });
    }
  }

  // COORDINATED_EXIT
  {
    const clusterWallets = new Set<string>([
      ...clusters.flatMap((c) => c.wallets),
      ...(clusters.length ? [] : earlyBuyers),
    ]);
    const sells = input.trades
      .filter((t) => t.kind === 'sell' && clusterWallets.has(t.wallet))
      .sort((a, b) => +a.blockTime - +b.blockTime);
    let done = false;
    for (let i = 0; i < sells.length && !done; i++) {
      const window = sells.filter((t) => +t.blockTime - +sells[i].blockTime <= 10 * 60_000);
      const distinct = new Set(window.map((t) => t.wallet));
      if (distinct.size < 3) continue;
      const startTs = +sells[i].blockTime / 1000;
      const before = [...input.candles].filter((c) => c.timestamp <= startTs).pop();
      const after = input.candles.filter((c) => c.timestamp >= startTs && c.timestamp <= startTs + 3600);
      const minAfter = after.length ? Math.min(...after.map((c) => c.close)) : null;
      if (before && minAfter !== null && before.close > 0) {
        const drop = (1 - minAfter / before.close) * 100;
        if (drop > 30) {
          hits.push({
            code: 'COORDINATED_EXIT', severity: 'critical',
            observed: `${distinct.size} cluster wallets sold within a 10-minute window starting ${sells[i].blockTime.toISOString()} while price fell ${drop.toFixed(1)}% within the following hour.`,
            inference: 'Coordinated dump by linked wallets.',
            evidence: window.slice(0, 12).map((t) => ({
              type: 'trade' as const, ref: t.txHash, url: solscanTx(t.txHash),
              snapshot: { wallet: t.wallet, txHash: t.txHash, blockTime: t.blockTime, volumeUsd: t.volumeUsd },
            })),
          });
          done = true;
        }
      }
    }
  }

  // LIQUIDITY_DRAIN
  {
    const snaps = input.snapshots.filter((s) => s.reserveUsd !== null).sort((a, b) => +a.takenAt - +b.takenAt);
    if (snaps.length >= 2) {
      const peak = Math.max(...snaps.map((s) => s.reserveUsd!));
      const latest = snaps[snaps.length - 1].reserveUsd!;
      if (peak > 0 && (1 - latest / peak) * 100 > 50) {
        // Pool-type guard (fleet research): reserve-USD falls with price on
        // graduated/canonical pools without any LP removal. Never infer a
        // pull from reserve alone on those pools.
        const canonical = input.dex === 'pumpswap' || input.dex === 'raydium';
        hits.push({
          code: 'LIQUIDITY_DRAIN', severity: 'critical',
          observed: `Pool reserve (USD) fell from a peak of $${Math.round(peak).toLocaleString()} to $${Math.round(latest).toLocaleString()} (−${((1 - latest / peak) * 100).toFixed(1)}%) across ${snaps.length} snapshots of pool ${short(input.poolAddress)} (dex: ${input.dex ?? 'unknown'}).`,
          inference: canonical
            ? 'Reserve fell alongside price on a graduated/canonical pool — consistent with tokens being sold into the pool; reserve data alone does not show liquidity was removed.'
            : 'Liquidity may have been removed from the pool, or tokens sold into it — reserve data alone cannot distinguish the two.',
          evidence: [
            { type: 'pool' as const, ref: input.poolAddress, url: solscanAcct(input.poolAddress), snapshot: { pool: input.poolAddress, peakReserveUsd: peak, latestReserveUsd: latest, mint: input.mint, dex: input.dex ?? null } },
            ...snaps.filter((_, i) => i === 0 || i === snaps.length - 1).map((s) => ({
              type: 'pool' as const, ref: input.poolAddress, url: solscanAcct(input.poolAddress),
              snapshot: { takenAt: s.takenAt, reserveUsd: s.reserveUsd, priceUsd: s.priceUsd ?? null },
            })),
          ],
        });
      }
    }
  }

  // PNL_SKEW
  {
    const top5 = [...input.traders].filter((t) => t.realizedPnlUsd !== null)
      .sort((a, b) => (b.realizedPnlUsd ?? 0) - (a.realizedPnlUsd ?? 0)).slice(0, 5);
    for (const c of clusters) {
      const inCluster = top5.filter((t) => c.wallets.includes(t.wallet));
      if (inCluster.length >= 3) {
        hits.push({
          code: 'PNL_SKEW', severity: 'warning',
          observed: `${inCluster.length} of the top 5 traders by realized profit belong to one funder cluster (${inCluster.map((t) => short(t.wallet)).join(', ')}).`,
          inference: 'Insiders in that cluster profited most.',
          evidence: inCluster.flatMap((t) => [
            { type: 'trader' as const, ref: t.wallet, url: solscanAcct(t.wallet), snapshot: { wallet: t.wallet, realizedPnlUsd: t.realizedPnlUsd } },
            { type: 'funding' as const, ref: t.wallet, url: solscanAcct(t.wallet), snapshot: { wallet: t.wallet, fundedBy: c.funder } },
          ]),
        });
        break;
      }
    }
  }

  // PROFIT_CONCENTRATION (standalone; no funder precondition — fleet B/C)
  {
    const positive = input.traders
      .filter((t) => (t.realizedPnlUsd ?? 0) > 0)
      .sort((a, b) => (b.realizedPnlUsd ?? 0) - (a.realizedPnlUsd ?? 0));
    const totalPos = positive.reduce((s, t) => s + (t.realizedPnlUsd ?? 0), 0);
    const top10 = positive.slice(0, 10);
    const top10Sum = top10.reduce((s, t) => s + (t.realizedPnlUsd ?? 0), 0);
    if (positive.length >= 5 && totalPos > 0 && top10Sum / totalPos > 0.25) {
      const early = top10.filter((t) => {
        const fb = firstBuys.get(t.wallet);
        return fb && input.poolCreatedAt && +fb.blockTime - +input.poolCreatedAt <= 600_000 && +fb.blockTime >= +input.poolCreatedAt;
      });
      const earlySum = early.reduce((s, t) => s + (t.realizedPnlUsd ?? 0), 0);
      if (top10Sum > 0 && earlySum / top10Sum > 0.5) {
        hits.push({
          code: 'PROFIT_CONCENTRATION', severity: 'warning',
          observed: `Top ${top10.length} traders captured ${(top10Sum / totalPos * 100).toFixed(1)}% of total positive realized PnL among returned top traders (max 50), and ${(earlySum / top10Sum * 100).toFixed(1)}% of that profit went to wallets whose first buy was within 10 minutes of pool creation.`,
          inference: 'Early entrants captured a disproportionate share of profit — consistent with a launch advantage; by itself this does not prove insider status.',
          evidence: top10.slice(0, 10).map((t) => ({
            type: 'trader' as const, ref: t.wallet, url: solscanAcct(t.wallet),
            snapshot: { wallet: t.wallet, realizedPnlUsd: t.realizedPnlUsd, firstBuyAt: firstBuys.get(t.wallet)?.blockTime ?? null },
          })),
        });
      }
    }
  }

  // SINGLE_WHALE_EXIT (observed-only variant; cause stays unresolved — fleet E)
  {
    const byWalletSells = new Map<string, SignalInput['trades']>();
    for (const t of input.trades) {
      if (t.kind !== 'sell') continue;
      byWalletSells.set(t.wallet, [...(byWalletSells.get(t.wallet) ?? []), t]);
    }
    let done = false;
    for (const [wallet, sells] of byWalletSells) {
      if (done) break;
      const sorted = [...sells].sort((a, b) => +a.blockTime - +b.blockTime);
      for (let i = 0; i < sorted.length && !done; i++) {
        const win = sorted.filter((t) => +t.blockTime - +sorted[i].blockTime <= 3_600_000);
        const sum = win.reduce((s, t) => s + Math.abs(t.volumeUsd ?? 0), 0);
        if (sum < 100_000) continue;
        const startTs = +sorted[i].blockTime / 1000;
        const before = [...input.candles].filter((c) => c.timestamp <= startTs).pop();
        const after = input.candles.filter((c) => c.timestamp >= startTs && c.timestamp <= startTs + 3600);
        if (!before || !after.length || before.close <= 0) continue;
        const drop = (1 - Math.min(...after.map((c) => c.close)) / before.close) * 100;
        if (drop > 30) {
          hits.push({
            code: 'SINGLE_WHALE_EXIT', severity: 'warning',
            observed: `One wallet (${short(wallet)}) sold $${Math.round(sum).toLocaleString()} within an hour starting ${sorted[i].blockTime.toISOString()} while price fell ${drop.toFixed(1)}% within the following hour.`,
            inference: 'Single-wallet exit — cause unresolved from trade data alone (insider sale, compromised wallet, and legitimate large exit look identical here).',
            evidence: win.slice(0, 12).map((t) => ({
              type: 'trade' as const, ref: t.txHash, url: solscanTx(t.txHash),
              snapshot: { wallet: t.wallet, txHash: t.txHash, blockTime: t.blockTime, volumeUsd: t.volumeUsd },
            })),
          });
          done = true;
        }
      }
    }
  }

  // SLOW_DRIP_EXIT (cluster sells across >=3 windows over >=1h — fleet C)
  {
    const clusterWallets = new Set<string>([
      ...clusters.flatMap((c) => c.wallets),
      ...(clusters.length ? [] : earlyBuyers),
    ]);
    const sells = input.trades
      .filter((t) => t.kind === 'sell' && clusterWallets.has(t.wallet))
      .sort((a, b) => +a.blockTime - +b.blockTime);
    if (sells.length >= 3 && input.candles.length) {
      const buckets = new Set(sells.map((t) => Math.floor(+t.blockTime / 600_000)));
      const spanMs = +sells[sells.length - 1].blockTime - +sells[0].blockTime;
      if (buckets.size >= 3 && spanMs >= 3_600_000 && spanMs <= 86_400_000) {
        const startTs = +sells[0].blockTime / 1000;
        const before = [...input.candles].filter((c) => c.timestamp <= startTs).pop();
        const after = input.candles.filter((c) => c.timestamp >= startTs && c.timestamp <= startTs + 86_400);
        if (before && after.length && before.close > 0) {
          const drop = (1 - Math.min(...after.map((c) => c.close)) / before.close) * 100;
          if (drop > 50) {
            const cum = sells.reduce((s, t) => s + Math.abs(t.volumeUsd ?? 0), 0);
            hits.push({
              code: 'SLOW_DRIP_EXIT', severity: 'warning',
              observed: `Cluster wallets sold across ${buckets.size} separate 10-minute windows over ${(spanMs / 3_600_000).toFixed(1)} hours (cumulative $${Math.round(cum).toLocaleString()} in fetched trades) while price fell ${drop.toFixed(1)}% from the last close before the first sell.`,
              inference: 'Gradual cluster exit rather than a single dump — consistent with a slow-drip sell-off.',
              evidence: sells.slice(0, 12).map((t) => ({
                type: 'trade' as const, ref: t.txHash, url: solscanTx(t.txHash),
                snapshot: { wallet: t.wallet, txHash: t.txHash, blockTime: t.blockTime, volumeUsd: t.volumeUsd },
              })),
            });
          }
        }
      }
    }
  }

  // FANOUT_FUNDER (excluded shared-service funder, still reported — fleet C T4)
  {
    const byFunderAll = new Map<string, string[]>();
    for (const w of tracedUniverse) {
      const f = input.funding.get(w);
      if (!f?.fundedBy) continue;
      byFunderAll.set(f.fundedBy, [...(byFunderAll.get(f.fundedBy) ?? []), w]);
    }
    for (const [funder, ws] of byFunderAll) {
      const excluded =
        input.frequentFunders?.has(funder) ||
        tracedUniverse.some((w) => input.funding.get(w)?.fundedBy === funder && isLikelySharedService(input.funding.get(w)?.funderLabel));
      if (ws.length >= 5 && excluded) {
        hits.push({
          code: 'FANOUT_FUNDER', severity: 'info',
          observed: `${ws.length} traced wallets were first funded by the same address ${short(funder)}, which is excluded from SHARED_FUNDER scoring as a likely shared service (frequent funder in our database or labelled shared service).`,
          inference: 'No common-control inference is drawn from a shared-service funder alone; the count is reported because blanket exclusion otherwise hides it.',
          evidence: ws.slice(0, 10).map((w) => ({
            type: 'funding' as const, ref: w, url: solscanAcct(w),
            snapshot: { wallet: w, fundedBy: funder, fundedAt: input.funding.get(w)?.fundedAt ?? null },
          })),
        });
        break;
      }
    }
  }

  // WASH_PATTERN — round-trip fleets + distributed wash + concentrated share (fleet E)
  {
    interface WStat { buyVol: number; sellVol: number; buys: SignalInput['trades']; sells: SignalInput['trades'] }
    const stats = new Map<string, WStat>();
    let total = 0;
    for (const t of input.trades) {
      const v = Math.abs(t.volumeUsd ?? 0);
      total += v;
      const s = stats.get(t.wallet) ?? { buyVol: 0, sellVol: 0, buys: [], sells: [] };
      if (t.kind === 'buy') { s.buyVol += v; s.buys.push(t); } else { s.sellVol += v; s.sells.push(t); }
      stats.set(t.wallet, s);
    }
    const totalTrades = input.trades.length;
    const bothSides = [...stats.values()].filter((s) => s.buys.length > 0 && s.sells.length > 0).length;

    const medianHoldSec = (s: WStat): number | null => {
      const holds: number[] = [];
      const sellsSorted = [...s.sells].sort((a, b) => +a.blockTime - +b.blockTime);
      for (const b of [...s.buys].sort((x, y) => +x.blockTime - +y.blockTime)) {
        const sell = sellsSorted.find((x) => +x.blockTime >= +b.blockTime);
        if (sell) holds.push((+sell.blockTime - +b.blockTime) / 1000);
      }
      if (holds.length < 3) return null;
      holds.sort((a, b) => a - b);
      return holds[Math.floor(holds.length / 2)];
    };
    const roundTrippers = [...stats.entries()]
      .map(([w, s]) => ({ w, s, hold: medianHoldSec(s) }))
      .filter(({ s, hold }) =>
        s.buys.length >= 5 && s.sells.length >= 5 && hold !== null && hold < 300 &&
        Math.max(s.buyVol, s.sellVol) > 0 &&
        Math.abs(s.buyVol - s.sellVol) / Math.max(s.buyVol, s.sellVol) < 0.1);
    const rtVol = roundTrippers.reduce((sum, { s }) => sum + s.buyVol + s.sellVol, 0);
    if (total > 0 && totalTrades >= 50 && roundTrippers.length >= 3 &&
        (rtVol / (2 * total) > 0.3 || (stats.size >= 8 && bothSides / stats.size > 0.5))) {
      hits.push({
        code: 'WASH_PATTERN', severity: 'warning',
        observed: `${roundTrippers.length} wallets show matched round-trip trading (≥5 buys and ≥5 sells within 10% USD, median hold <5 min) across ${totalTrades} fetched trades from ${stats.size} wallets; ${bothSides} of ${stats.size} wallets both bought and sold.`,
        inference: 'Inflated activity from round-trip wallets rather than directional trading.',
        evidence: roundTrippers.slice(0, 10).map(({ w, s, hold }) => ({
          type: 'wallet' as const, ref: w, url: solscanAcct(w),
          snapshot: { wallet: w, buyUsd: Math.round(s.buyVol), sellUsd: Math.round(s.sellVol), medianHoldSec: hold === null ? null : Math.round(hold) },
        })),
      });
    }

    if (totalTrades >= 20 && stats.size >= 20 && totalTrades / stats.size > 20) {
      hits.push({
        code: 'WASH_PATTERN', severity: 'warning',
        observed: `${totalTrades} fetched trades from only ${stats.size} wallets (${(totalTrades / stats.size).toFixed(1)} trades per wallet) in the fetched window.`,
        inference: 'Volume is generated by very few wallets trading repeatedly — distributed wash pattern. (Window is the fetched trade set; full-history counts would be higher.)',
        evidence: [...stats.entries()].sort((a, b) => (b[1].buys.length + b[1].sells.length) - (a[1].buys.length + a[1].sells.length)).slice(0, 10).map(([w, s]) => ({
          type: 'wallet' as const, ref: w, url: solscanAcct(w),
          snapshot: { wallet: w, trades: s.buys.length + s.sells.length },
        })),
      });
    }

    const byVol = [...stats.entries()].map(([w, s]) => [w, s.buyVol + s.sellVol] as const).sort((a, b) => b[1] - a[1]);
    const top3 = byVol.slice(0, 3);
    const topVol = top3.reduce((s, [, v]) => s + v, 0);
    if (total > 0 && totalTrades >= 100 && top3.length === 3 && topVol / total > 0.4) {
      hits.push({
        code: 'WASH_PATTERN', severity: 'warning',
        observed: `Top 3 wallets account for ${((topVol / total) * 100).toFixed(1)}% of traded USD volume across ${totalTrades} fetched trades (${top3.map(([w]) => short(w)).join(', ')}).`,
        inference: 'Inflated activity concentrated in few wallets.',
        evidence: top3.map(([w, v]) => ({
          type: 'wallet' as const, ref: w, url: solscanAcct(w),
          snapshot: { wallet: w, volumeUsd: Math.round(v) },
        })),
      });
    }
  }

  return hits;
}

export function scoreHits(hits: SignalHit[]): number {
  const codes = new Set(hits.map((h) => h.code));
  let s = 0;
  for (const c of codes) s += SIGNAL_WEIGHTS[c] ?? 0;
  return Math.min(100, s);
}
