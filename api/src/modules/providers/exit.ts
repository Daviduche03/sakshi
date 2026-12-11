import { num, getToken } from './coingecko.js';

/**
 * Exit exposure (add-on): constant-product approximation.
 * out = y * d(1-f) / (x + d(1-f));  impact = 1 - (out/d) / (y/x)
 * Only for constant-product pools; other pool types return modeled=false.
 */

const FEE_BY_DEX: Record<string, number> = {
  raydium: 0.0025,
  raydium_cpmm: 0.0025,
  pumpswap: 0.0025,
  pumpfun: 0.01,
  meteora: 0.0025,
};
const CONSTANT_PRODUCT_DEX = new Set([
  'raydium', 'raydium_cpmm', 'pumpswap', 'pumpfun',
]);

export interface ExitSample {
  sizeUsd: number;
  tokensSold: number | null;
  outUsd: number | null;
  priceImpactPct: number | null;
}

export interface ExitExposure {
  modeled: boolean;
  reason?: string;
  dex: string | null;
  feePct: number;
  poolAddress: string | null;
  reserveUsd: number | null;
  priceUsd: number | null;
  samples: ExitSample[];
  curve: { shareOfPoolPct: number; outUsd: number | null }[];
}

export function computeExit(args: {
  x: number | null; // token balance in pool
  y: number | null; // quote balance in pool
  quotePriceUsd: number | null;
  tokenPriceUsd: number | null;
  dex: string | null;
  reserveUsd: number | null;
  poolAddress: string | null;
}): ExitExposure {
  const fee: number = args.dex ? (FEE_BY_DEX[args.dex] ?? 0.0025) : 0.0025;
  const base: ExitExposure = {
    modeled: false, dex: args.dex, feePct: fee * 100,
    poolAddress: args.poolAddress, reserveUsd: args.reserveUsd,
    priceUsd: args.tokenPriceUsd, samples: [], curve: [],
  };
  if (!args.dex || !CONSTANT_PRODUCT_DEX.has(args.dex)) {
    return { ...base, reason: 'depth not modeled (not a constant-product pool)' };
  }
  const x: number | null = args.x;
  const y: number | null = args.y;
  if (!x || !y || x <= 0 || y <= 0 || !args.tokenPriceUsd || !args.quotePriceUsd) {
    return { ...base, reason: 'pool composition unavailable' };
  }
  const xx = x; const yy = y; // narrowed non-null above
  const outForTokens = (d: number) => (yy * d * (1 - fee)) / (xx + d * (1 - fee));
  const samples: ExitSample[] = [500, 2000, 10000].map((sizeUsd) => {
    const d = sizeUsd / args.tokenPriceUsd!;
    const outQuote = outForTokens(d);
    const outUsd = outQuote * args.quotePriceUsd!;
    const impact = 1 - outUsd / sizeUsd;
    return { sizeUsd, tokensSold: d, outUsd, priceImpactPct: impact * 100 };
  });
  const curve = [1, 2, 5, 10, 20, 35, 50].map((pct) => {
    const d = (xx * pct) / 100;
    return { shareOfPoolPct: pct, outUsd: outForTokens(d) * args.quotePriceUsd! };
  });
  return { ...base, modeled: true, samples, curve };
}

export async function exitForMint(mint: string, peakReserveUsd?: number | null): Promise<{
  exposure: ExitExposure;
  peakReserveUsd: number | null;
  reserveDropPct: number | null;
  symbol: string | null;
}> {
  const tok = await getToken(mint);
  const pool = [...tok.pools].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0];
  if (!pool) {
    return {
      exposure: { modeled: false, reason: 'no pool found', dex: null, feePct: 0.25, poolAddress: null, reserveUsd: null, priceUsd: tok.priceUsd, samples: [], curve: [] },
      peakReserveUsd: null, reserveDropPct: null, symbol: tok.symbol,
    };
  }
  // Orient balances: x = this token, y = quote side.
  const tokenIsBase = !pool.baseMint || pool.baseMint === mint;
  const x = tokenIsBase ? pool.baseTokenBalance : pool.quoteTokenBalance;
  const y = tokenIsBase ? pool.quoteTokenBalance : pool.baseTokenBalance;
  const quotePrice =
    tokenIsBase ? (pool.quoteTokenPriceUsd ?? num((pool.raw as any)?.attributes?.quote_token_price_usd))
                : (pool.priceUsd ?? tok.priceUsd);
  const exposure = computeExit({
    x, y,
    quotePriceUsd: tokenIsBase ? quotePrice : pool.quoteTokenPriceUsd,
    tokenPriceUsd: tok.priceUsd ?? pool.priceUsd,
    dex: pool.dex, reserveUsd: pool.reserveUsd, poolAddress: pool.poolAddress,
  });
  const peak = peakReserveUsd ?? pool.reserveUsd;
  const drop =
    peak && pool.reserveUsd !== null && peak > 0
      ? (1 - pool.reserveUsd / peak) * 100
      : null;
  return { exposure, peakReserveUsd: peak, reserveDropPct: drop, symbol: tok.symbol };
}
