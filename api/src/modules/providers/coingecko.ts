import { config, hasCoingeckoKey } from '../../core/config.js';

/**
 * CoinGecko (GeckoTerminal onchain) client — server-side only.
 * Every response is returned as { raw, ... } so callers store the raw JSON
 * beside normalized rows (build-scope hard rule). Defensive parsing:
 * JSON:API shape data[].attributes / included[].
 */

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
export function str(v: unknown): string | null {
  return typeof v === 'string' && v.length ? v : null;
}
function stripNetwork(id: string | null | undefined): string | null {
  if (!id) return null;
  return id.replace(/^solana_/, '');
}

// --- tiny rate guard: serialize calls, >=650ms apart (~90/min max) ---
let queue: Promise<unknown> = Promise.resolve();
let lastCallAt = 0;
function throttle(): Promise<void> {
  const run = async () => {
    const wait = Math.max(0, 650 - (Date.now() - lastCallAt));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastCallAt = Date.now();
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

// --- in-memory cache (per-process; DB still stores raw) ---
const cache = new Map<string, { at: number; data: unknown }>();
const CACHE_TTL_MS = 20_000;

export async function cgGet<T = unknown>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  opts: { cacheMs?: number } = {},
): Promise<{ data: T; raw: T }> {
  if (!hasCoingeckoKey()) {
    throw new Error(
      'COINGECKO_API_KEY is not set. Paste your Pro/Analyst key into repo-root .env',
    );
  }
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][],
  ).toString();
  const url = `${config.coingeckoBaseUrl}${path}${qs ? `?${qs}` : ''}`;
  const ttl = opts.cacheMs ?? CACHE_TTL_MS;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) {
    return { data: hit.data as T, raw: hit.data as T };
  }
  await throttle();
  // 3 retries on 429 / 5xx
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          accept: 'application/json',
          'x-cg-pro-api-key': config.coingeckoApiKey,
        },
      });
      if (res.status === 429 || res.status >= 500) {
        const body = await res.text();
        throw new Error(`CoinGecko ${res.status}: ${body.slice(0, 300)}`);
      }
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`CoinGecko ${res.status} ${path}: ${body.slice(0, 400)}`);
      }
      const json = (await res.json()) as T;
      cache.set(url, { at: Date.now(), data: json });
      return { data: json, raw: json };
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!/429|5\d\d|fetch|network/i.test(msg) || attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr;
}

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

type AnyRec = Record<string, any>;

function poolFromItem(item: AnyRec, includedById: Map<string, AnyRec>): PoolInfo {
  const a: AnyRec = item.attributes ?? {};
  const relBaseId: string | undefined = item.relationships?.base_token?.data?.id;
  const relQuoteId: string | undefined = item.relationships?.quote_token?.data?.id;
  const relDexId: string | undefined = item.relationships?.dex?.data?.id;
  const baseIncluded = relBaseId ? includedById.get(relBaseId) : undefined;
  const dexIncluded = relDexId ? includedById.get(relDexId) : undefined;
  const h24 = a.transactions?.h24 ?? {};
  return {
    poolAddress: a.address ?? stripNetwork(item.id) ?? '',
    mint: stripNetwork(relBaseId) ?? stripNetwork(baseIncluded?.id),
    baseMint: stripNetwork(relBaseId) ?? stripNetwork(baseIncluded?.id),
    quoteMint: stripNetwork(relQuoteId),
    symbol: str(baseIncluded?.attributes?.symbol) ?? str(a.base_token_symbol),
    name: str(a.name),
    poolCreatedAt: a.pool_created_at ? new Date(a.pool_created_at) : null,
    reserveUsd: num(a.reserve_in_usd),
    priceUsd: num(a.base_token_price_usd) ?? num(a.token_price_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    buys24h: h24.buys ?? null,
    sells24h: h24.sells ?? null,
    buyers24h: h24.buyers ?? null,
    sellers24h: h24.sellers ?? null,
    priceChangeH24: num(a.price_change_percentage?.h24),
    baseTokenBalance: num(a.base_token_balance),
    quoteTokenBalance: num(a.quote_token_balance),
    quoteTokenPriceUsd: num(a.quote_token_price_usd),
    dex: str(relDexId) ?? str(dexIncluded?.attributes?.name),
    raw: item,
    itemRaw: item,
  };
}

export async function listNewPools(page = 1) {
  const { raw } = await cgGet<AnyRec>('/onchain/networks/solana/new_pools', {
    include: 'base_token,quote_token,dex',
    page,
  });
  const includedById = new Map<string, AnyRec>(
    ((raw.included ?? []) as AnyRec[]).map((i) => [i.id, i]),
  );
  const pools = ((raw.data ?? []) as AnyRec[]).map((it) =>
    poolFromItem(it, includedById),
  );
  return { pools, raw };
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

export async function getToken(mint: string): Promise<TokenInfo> {
  let raw: AnyRec;
  try {
    raw = (await cgGet<AnyRec>(`/onchain/networks/solana/tokens/${mint}`, {
      include: 'top_pools', include_composition: 'true',
    })).raw;
  } catch {
    raw = (await cgGet<AnyRec>(`/onchain/networks/solana/tokens/${mint}`, {
      include: 'top_pools',
    }, { cacheMs: 0 })).raw;
  }
  const a: AnyRec = raw.data?.attributes ?? {};
  const includedById = new Map<string, AnyRec>(
    ((raw.included ?? []) as AnyRec[]).filter((i) => i.type === 'pool').map((i) => [i.id, i]),
  );
  // included pools only; fall back to rel ids if needed
  const pools = ((raw.included ?? []) as AnyRec[])
    .filter((i) => i.type === 'pool')
    .map((it) => poolFromItem(it, includedById));
  return {
    mint,
    symbol: str(a.symbol),
    name: str(a.name),
    priceUsd: num(a.price_usd),
    totalSupply: str(a.total_supply),
    pools,
    raw,
  };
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

export async function getPoolTrades(
  poolAddress: string,
  opts: { maxPages?: number } = {},
): Promise<{ trades: TradeInfo[]; raw: unknown }> {
  const maxPages = opts.maxPages ?? 1;
  const all: TradeInfo[] = [];
  const raws: unknown[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    let raw: AnyRec;
    try {
      raw = (await cgGet<AnyRec>(
        `/onchain/networks/solana/pools/${poolAddress}/trades`,
        {
          trading_period: '1d',
          per_page: 300,
          include_anomalous: 'true',
          ...(cursor ? { cursor } : {}),
        },
        { cacheMs: 10_000 },
      )).raw;
    } catch (e) {
      if (page > 0) break; // cursor pagination is Analyst+; keep what we have
      // Lower plans reject Analyst params — bare call returns last 300/24h.
      raw = (await cgGet<AnyRec>(
        `/onchain/networks/solana/pools/${poolAddress}/trades`, {},
        { cacheMs: 10_000 },
      )).raw;
    }
    raws.push(raw);
    for (const it of (raw.data ?? []) as AnyRec[]) {
      const at = it.attributes ?? {};
      const wallet = str(at.tx_from_address);
      if (!it.id || !wallet || !at.tx_hash || !at.block_timestamp) continue;
      all.push({
        id: String(it.id),
        txHash: String(at.tx_hash),
        wallet,
        kind: at.kind === 'sell' ? 'sell' : 'buy',
        volumeUsd: num(at.volume_in_usd),
        blockTime: new Date(at.block_timestamp),
        isAnomalous: Boolean(at.is_anomalous),
        raw: it,
      });
    }
    cursor = raw.meta?.next_cursor ?? undefined;
    if (!cursor) break;
  }
  return { trades: all, raw: raws.length === 1 ? raws[0] : raws };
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

export async function getTopHolders(
  mint: string,
): Promise<{ holders: HolderInfo[]; raw: unknown }> {
  let raw: AnyRec;
  try {
    raw = (await cgGet<AnyRec>(`/onchain/networks/solana/tokens/${mint}/top_holders`, {
      holders: 'max', include_pnl_details: 'true',
    })).raw;
  } catch {
    raw = (await cgGet<AnyRec>(`/onchain/networks/solana/tokens/${mint}/top_holders`, {
      holders: 'max',
    }, { cacheMs: 0 })).raw;
  }
  const list: AnyRec[] = raw.data?.attributes?.holders ?? [];
  return {
    holders: list
      .filter((h) => h.address)
      .map((h) => ({
        address: String(h.address),
        label: str(h.label),
        pctSupply: num(h.percentage),
        valueUsd: num(h.value),
        amount: str(h.amount),
        realizedPnlUsd: num(h.realized_pnl_usd),
        unrealizedPnlUsd: num(h.unrealized_pnl_usd),
        raw: h,
      })),
    raw,
  };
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

export async function getTopTraders(
  mint: string,
): Promise<{ traders: TraderInfo[]; raw: unknown }> {
  let raw: AnyRec;
  try {
    raw = (await cgGet<AnyRec>(`/onchain/networks/solana/tokens/${mint}/top_traders`, {
      traders: 'max', sort: 'realized_pnl_usd_desc', include_address_label: 'true',
    })).raw;
  } catch {
    raw = (await cgGet<AnyRec>(`/onchain/networks/solana/tokens/${mint}/top_traders`, {
      traders: 'max',
    }, { cacheMs: 0 })).raw;
  }
  const list: AnyRec[] = raw.data?.attributes?.traders ?? [];
  return {
    traders: list
      .filter((t) => t.address)
      .map((t) => ({
        address: String(t.address),
        label: str(t.label),
        type: str(t.type),
        realizedPnlUsd: num(t.realized_pnl_usd),
        unrealizedPnlUsd: num(t.unrealized_pnl_usd),
        totalBuyUsd: num(t.total_buy_usd),
        totalSellUsd: num(t.total_sell_usd),
        tokenBalance: num(t.token_balance),
        raw: t,
      })),
    raw,
  };
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export async function getOhlcv(
  poolAddress: string,
  timeframe: 'minute' | 'hour' | 'day' = 'minute',
  aggregate = 1,
): Promise<{ candles: OhlcvCandle[]; raw: unknown }> {
  const { raw } = await cgGet<AnyRec>(
    `/onchain/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}`,
    { aggregate, currency: 'usd', limit: 1000 },
    { cacheMs: 30_000 },
  );
  const list: unknown[] =
    raw.data?.attributes?.ohlcv_list ?? raw.ohlcv_list ?? [];
  const candles: OhlcvCandle[] = (list as number[][])
    .filter((c) => Array.isArray(c) && c.length >= 6)
    .map((c) => ({
      timestamp: Number(c[0]),
      open: Number(c[1]),
      high: Number(c[2]),
      low: Number(c[3]),
      close: Number(c[4]),
      volume: Number(c[5]),
    }))
    .sort((a, b) => a.timestamp - b.timestamp);
  return { candles, raw };
}
