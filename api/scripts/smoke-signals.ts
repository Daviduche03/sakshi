import { runSignals, scoreHits } from '../src/modules/agent/signals.js';

const t0 = new Date('2026-12-11T10:00:00Z');
const W = (n: number) => `Wallet${n}aaaaaaaaaaaaaaaaaaaaaaaaaaaa${n}`.slice(0, 44);
const F = 'Funder9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'.padEnd(44, 'x');
const trades: any[] = [];
const buyers = [1, 2, 3, 4, 5, 6].map(W);
buyers.forEach((w, i) => trades.push({ wallet: w, kind: 'buy', volumeUsd: 1000, blockTime: new Date(+t0 + i * 1000), txHash: `txbuy${i}` }));
buyers.slice(0, 4).forEach((w, i) => trades.push({ wallet: w, kind: 'sell', volumeUsd: 5000, blockTime: new Date(+t0 + 3600_000 + i * 60_000), txHash: `txsell${i}` }));
trades.push({ wallet: W(9), kind: 'buy', volumeUsd: 100, blockTime: new Date(+t0 + 7200_000), txHash: 'txlate' });
// Round-trip wash fleet (P0): 3 wallets, 8 matched buy/sell pairs of $200, ~1 min holds
[40, 41, 42].forEach((n, wi) => {
  for (let i = 0; i < 8; i++) {
    const bt = +t0 + 3600_000 + wi * 600_000 + i * 120_000;
    trades.push({ wallet: W(n), kind: 'buy', volumeUsd: 200, blockTime: new Date(bt), txHash: `washbuy${n}-${i}` });
    trades.push({ wallet: W(n), kind: 'sell', volumeUsd: 200, blockTime: new Date(bt + 60_000), txHash: `washsell${n}-${i}` });
  }
});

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
const codes = new Set(hits.map((h) => h.code));
for (const required of ['WASH_PATTERN', 'PROFIT_CONCENTRATION']) {
  if (!codes.has(required)) { console.error(`FAIL missing P0 code ${required}`); process.exit(1); }
}
console.log('PASS P0 codes present: WASH_PATTERN (round-trip), PROFIT_CONCENTRATION');

// --- Scenario 2: single-whale exit + slow-drip exit + fanout funder ---
const F2 = 'FunderTwoDripClusterAddressxxxxxxxxxxx1'.padEnd(44, 'y');
const FREQ = 'FrequentExchangeHotWalletxxxxxxxxxxxx2'.padEnd(44, 'z');
const t2: any[] = [];
// whale: $180k sold in 5 min at t0+2h
[0, 1, 2].forEach((i) => t2.push({ wallet: W(50), kind: 'sell', volumeUsd: 60000, blockTime: new Date(+t0 + 7200_000 + i * 120_000), txHash: `whale${i}` }));
// drip cluster: 3 wallets sell $1k each at +3h, +4h, +5h
[60, 61, 62].forEach((n) => [3, 4, 5].forEach((h) =>
  t2.push({ wallet: W(n), kind: 'sell', volumeUsd: 1000, blockTime: new Date(+t0 + h * 3600_000), txHash: `drip${n}-${h}` })));
const funding2 = new Map<string, any>();
[60, 61, 62].forEach((n) => funding2.set(W(n), { fundedBy: F2, funderLabel: null, fundedAt: new Date(+t0 - 3600_000), fundedAmountSol: 1 }));
[70, 71, 72, 73, 74, 75].forEach((n) => funding2.set(W(n), { fundedBy: FREQ, funderLabel: 'binance', fundedAt: new Date(+t0 - 3600_000), fundedAmountSol: 1 }));
const hits2 = runSignals({
  mint: 'Smoke2Mint1111111111111111111111111111111',
  poolAddress: 'Smoke2Pool1111111111111111111111111111',
  poolCreatedAt: t0, trades: t2,
  holders: [70, 71, 72, 73, 74, 75].map((n) => ({ wallet: W(n), pctSupply: 0.1 })),
  traders: [], funding: funding2, earlyBuyers: [W(60), W(61), W(62)],
  frequentFunders: new Set([FREQ]),
  snapshots: [], dex: 'raydium',
  candles: [
    { timestamp: (+t0 + 7200_000) / 1000, close: 1 },
    { timestamp: (+t0 + 7200_000 + 1800) / 1000, close: 0.5 },
    { timestamp: (+t0 + 3 * 3600_000) / 1000, close: 1 },
    { timestamp: (+t0 + 6 * 3600_000) / 1000, close: 0.4 },
  ],
});
const codes2 = new Set(hits2.map((h) => h.code));
console.log('scenario2 codes:', [...codes2].join(','));
for (const required of ['SINGLE_WHALE_EXIT', 'SLOW_DRIP_EXIT', 'FANOUT_FUNDER']) {
  if (!codes2.has(required)) { console.error(`FAIL scenario2 missing ${required}`); process.exit(1); }
  if (!hits2.filter((h) => h.code === required).every((h) => h.evidence.length > 0)) { console.error(`FAIL scenario2 evidence ${required}`); process.exit(1); }
}
console.log('PASS scenario2: SINGLE_WHALE_EXIT, SLOW_DRIP_EXIT, FANOUT_FUNDER all fire with evidence');
