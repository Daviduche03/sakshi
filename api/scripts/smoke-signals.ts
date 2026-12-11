import { runSignals, scoreHits } from '../src/modules/agent/signals.js';

const t0 = new Date('2026-12-11T10:00:00Z');
const W = (n: number) => `Wallet${n}aaaaaaaaaaaaaaaaaaaaaaaaaaaa${n}`.slice(0, 44);
const F = 'Funder9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'.padEnd(44, 'x');
const trades: any[] = [];
const buyers = [1, 2, 3, 4, 5, 6].map(W);
buyers.forEach((w, i) => trades.push({ wallet: w, kind: 'buy', volumeUsd: 1000, blockTime: new Date(+t0 + i * 1000), txHash: `txbuy${i}` }));
buyers.slice(0, 4).forEach((w, i) => trades.push({ wallet: w, kind: 'sell', volumeUsd: 5000, blockTime: new Date(+t0 + 3600_000 + i * 60_000), txHash: `txsell${i}` }));
trades.push({ wallet: W(9), kind: 'buy', volumeUsd: 100, blockTime: new Date(+t0 + 7200_000), txHash: 'txlate' });

const funding = new Map(buyers.map((w) => [w, {
  fundedBy: F, funderLabel: null,
  fundedAt: new Date(+t0 - 2 * 3600_000), fundedAmountSol: 2,
}]));

const hits = runSignals({
  mint: 'SmokeMint1111111111111111111111111111111',
  poolAddress: 'SmokePool11111111111111111111111111111',
  poolCreatedAt: t0, trades,
  holders: [
    { wallet: buyers[0], pctSupply: 25 }, { wallet: buyers[1], pctSupply: 18 },
    { wallet: W(20), pctSupply: 12 }, { wallet: W(21), pctSupply: 5 },
  ],
  traders: [...buyers.slice(0, 3), W(30), W(31)].map((w, i) => ({ wallet: w, realizedPnlUsd: 10000 - i * 1000 })),
  funding, earlyBuyers: buyers,
  snapshots: [
    { takenAt: t0, reserveUsd: 100000 },
    { takenAt: new Date(+t0 + 7200_000), reserveUsd: 30000 },
  ],
  candles: [
    { timestamp: +t0 / 1000, close: 1 },
    { timestamp: (+t0 + 3600_000) / 1000, close: 1 },
    { timestamp: (+t0 + 3900_000) / 1000, close: 0.3 },
  ],
});
console.log(hits.map((h) => `${h.code} ev=${h.evidence.length} :: ${h.observed}`));
console.log('codes:', [...new Set(hits.map((h) => h.code))].join(','));
console.log('score:', scoreHits(hits));
if (!hits.every((h) => h.evidence.length > 0)) { console.error('FAIL evidence'); process.exit(1); }
console.log('PASS all hits carry evidence');
