import { config } from '../../core/config.js';

/**
 * Funding lookup via raw Solana RPC (the RPC fallback from the build scope).
 * Helius /v1/wallet/{wallet}/funded-by is paid-plan (403 on Free), so we
 * page getSignaturesForAddress back to the wallet's oldest signature and
 * read its first inbound SOL transfer. Works best for fresh wallets with
 * short histories — exactly the suspicious ones.
 * Returns the IMMEDIATE funder only, never an ultimate source.
 */

export interface FundingResult {
  fundedBy: string | null;
  fundedAmountSol: number | null;
  fundedAt: Date | null;
  signature: string | null;
  truncated: boolean;
  raw: unknown;
}

async function rpc<T = any>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(config.solanaRpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`Solana RPC ${method} HTTP ${res.status}`);
  const json: any = await res.json();
  if (json.error) throw new Error(`Solana RPC ${method}: ${JSON.stringify(json.error).slice(0, 300)}`);
  return json.result as T;
}

const MAX_SIG_PAGES = 6; // 1000/page — fresh wallets need far less

export async function oldestSignatures(
  address: string,
  maxPages = MAX_SIG_PAGES,
): Promise<{ signatures: any[]; truncated: boolean }> {
  const all: any[] = [];
  let before: string | undefined;
  let truncated = false;
  for (let page = 0; page < maxPages; page++) {
    const batch = await rpc<any[]>('getSignaturesForAddress', [
      address,
      { limit: 1000, ...(before ? { before } : {}) },
    ]);
    if (!batch?.length) break;
    all.push(...batch);
    before = batch[batch.length - 1].signature;
    if (batch.length < 1000) break;
    if (page === maxPages - 1) truncated = true; // hit cap, oldest unknown
  }
  all.reverse(); // oldest first
  return { signatures: all, truncated };
}

function funderFromTx(tx: any, wallet: string): { fundedBy: string; amountSol: number } | null {
  const msg = tx?.transaction?.message;
  const meta = tx?.meta;
  if (!msg || !meta) return null;

  // 1) Prefer an explicit parsed system transfer TO the wallet.
  const instructions: any[] = msg.instructions ?? [];
  for (const ix of instructions) {
    const p = ix?.parsed;
    if (p?.type === 'transfer' && p?.info?.destination === wallet && p?.info?.source && p.info.source !== wallet) {
      return { fundedBy: String(p.info.source), amountSol: Number(p.info.lamports ?? 0) / 1e9 };
    }
  }
  // 2) Balance-diff fallback: wallet gained SOL, largest loser funded it.
  const keys: any[] = msg.accountKeys ?? [];
  const addrOf = (k: any) => (typeof k === 'string' ? k : k?.pubkey);
  const pre: number[] = meta.preBalances ?? [];
  const post: number[] = meta.postBalances ?? [];
  const wi = keys.findIndex((k) => addrOf(k) === wallet);
  if (wi < 0 || post[wi] - pre[wi] <= 0) return null;
  let best: { addr: string; loss: number } | null = null;
  keys.forEach((k, i) => {
    const loss = pre[i] - post[i];
    if (loss > 0 && addrOf(k) !== wallet && (!best || loss > best.loss)) {
      best = { addr: addrOf(k), loss };
    }
  });
  if (!best) return null;
  return { fundedBy: (best as { addr: string }).addr, amountSol: (post[wi] - pre[wi]) / 1e9 };
}

export async function getWalletFundingRpc(address: string): Promise<FundingResult> {
  const { signatures, truncated } = await oldestSignatures(address);
  if (!signatures.length) {
    return {
      fundedBy: null, fundedAmountSol: null, fundedAt: null, signature: null,
      truncated, raw: { reason: 'no_signatures', address },
    };
  }
  if (truncated) {
    // History longer than our page cap: the oldest signature we scanned is
    // NOT the wallet's first. Returning a funder from this window would
    // mislabel a later transfer as the first funding (found live on $ANSEM,
    // Dec 2026). Report unknown instead — fresh wallets, our target, have
    // short histories and never truncate.
    return {
      fundedBy: null, fundedAmountSol: null, fundedAt: null, signature: null,
      truncated: true,
      raw: { reason: 'truncated_history', address, scannedFromSignature: signatures[0]?.signature ?? null, scannedCount: signatures.length },
    };
  }
  // Walk from the oldest tx forward until an inbound SOL transfer to this wallet.
  const probe = signatures.slice(0, 25);
  for (const s of probe) {
    if (s.err) continue;
    let tx: any;
    try {
      tx = await rpc<any>('getTransaction', [
        s.signature,
        { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 },
      ]);
    } catch {
      continue;
    }
    if (!tx) continue;
    const f = funderFromTx(tx, address);
    if (f) {
      return {
        fundedBy: f.fundedBy,
        fundedAmountSol: f.amountSol,
        fundedAt: s.blockTime ? new Date(s.blockTime * 1000) : null,
        signature: s.signature,
        truncated,
        raw: { source: 'solana_rpc', signature: s.signature, blockTime: s.blockTime, funder: f },
      };
    }
  }
  return {
    fundedBy: null, fundedAmountSol: null, fundedAt: null, signature: null,
    truncated,
    raw: { reason: 'no_inbound_sol_transfer_in_oldest_25', address, scanned: probe.length },
  };
}

/** Labels that indicate a shared service, not a common controller. */
export function isLikelySharedService(label: string | null | undefined): boolean {
  if (!label) return false;
  return /exchange|binance|coinbase|kraken|bybit|okx|kucoin|cex|hot wallet/i.test(label);
}
