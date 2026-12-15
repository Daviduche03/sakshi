export type { ExitExposure, ExitSample } from './exit.js';
export type { FundingResult } from './funding.js';

// ── CoinGecko response shapes (formerly coingecko.ts) ────────────────────

export interface PoolInfo {
  poolAddress: string;
  mint: string | null; // base token mint if determinable
  baseMint: string | null;
  quoteMint: string | null;
  symbol: string | null;
  name: string | null;
  poolCreatedAt: Date | null;
  reserveUsd: number | null;
  priceUsd: number | null; // base token price
  volume24hUsd: number | null;
  buys24h: number | null;
  sells24h: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
  priceChangeH24: number | null;
  baseTokenBalance: number | null;
  quoteTokenBalance: number | null;
  quoteTokenPriceUsd: number | null;
  dex: string | null;
  raw: unknown;
  itemRaw: unknown;
}

export interface TokenInfo {
  mint: string;
  symbol: string | null;
  name: string | null;
  priceUsd: number | null;
  totalSupply: string | null;
  pools: PoolInfo[];
  raw: unknown;
}

export interface TradeInfo {
  id: string;
  txHash: string;
  wallet: string;
  kind: string; // buy | sell
  volumeUsd: number | null;
  blockTime: Date;
  isAnomalous: boolean;
  raw: unknown;
}

export interface HolderInfo {
  address: string;
  label: string | null;
  pctSupply: number | null;
  valueUsd: number | null;
  amount: string | null;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  raw: unknown;
}

export interface TraderInfo {
  address: string;
  label: string | null;
  type: string | null;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  totalBuyUsd: number | null;
  totalSellUsd: number | null;
  tokenBalance: number | null;
  raw: unknown;
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
