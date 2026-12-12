import { config } from '../../core/config.js';
import type { AccountDelta, ParsedTransfer, ParsedTxFlow, TokenDelta } from './types.js';

/**
 * Transaction flow parsing from Solana RPC (jsonParsed).
 * Balance deltas are reconstructed from pre/post balances — this works for
 * any transaction including program-internal (CPI) movements, at the cost
 * of being a reconstruction rather than instruction-level truth. Parsed
 * transfers are reported alongside when the program exposes them.
 */

export async function rpcCall<T = any>(method: string, params: unknown[]): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(config.solanaRpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      if (res.status === 429) throw new Error(`Solana RPC ${method} HTTP 429`);
      if (!res.ok) throw new Error(`Solana RPC ${method} HTTP ${res.status}`);
      const json: any = await res.json();
      if (json.error) throw new Error(`Solana RPC ${method}: ${JSON.stringify(json.error).slice(0, 300)}`);
      return json.result as T;
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!/429|Too Many|rate/i.test(msg) || attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function getTransactionParsed(signature: string): Promise<any> {
  // Public RPC load-balances across nodes; a null result can be transient
  // for older transactions. Retry a few times before declaring not-found.
  let tx: any = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    tx = await rpcCall('getTransaction', [
      signature,
      { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 },
    ]);
    if (tx) return tx;
    if (attempt < 2) await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
  }
  return tx;
}

interface TokenBal {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount?: { amount?: string; decimals?: number; uiAmountString?: string };
}

function tokenDeltasByAccount(
  pre: TokenBal[] | undefined,
  post: TokenBal[] | undefined,
  keys: string[],
): Map<number, TokenDelta[]> {
  const map = new Map<number, TokenDelta[]>();
  const idx = (list: TokenBal[] | undefined) => {
    const m = new Map<string, TokenBal>();
    for (const b of list ?? []) m.set(`${b.accountIndex}:${b.mint}`, b);
    return m;
  };
  const preM = idx(pre);
  const postM = idx(post);
  const allKeys = new Set([...preM.keys(), ...postM.keys()]);
  for (const k of allKeys) {
    const [acctIdxStr, mint] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
    const accountIndex = Number(acctIdxStr);
    const bPre = preM.get(k);
    const bPost = postM.get(k);
    const preAmt = parseFloat(bPre?.uiTokenAmount?.uiAmountString ?? '0');
    const postAmt = parseFloat(bPost?.uiTokenAmount?.uiAmountString ?? '0');
    const delta = postAmt - preAmt;
    if (!delta) continue;
    const owner = bPost?.owner ?? bPre?.owner ?? null;
    const decimals = bPost?.uiTokenAmount?.decimals ?? bPre?.uiTokenAmount?.decimals ?? 0;
    const arr = map.get(accountIndex) ?? [];
    arr.push({ mint, account: keys[accountIndex] ?? '', owner, deltaUi: delta, decimals });
    map.set(accountIndex, arr);
  }
  return map;
}

function collectTransfers(instructions: any[], out: ParsedTransfer[]): void {
  for (const ix of instructions ?? []) {
    const p = ix?.parsed;
    if (!p) continue;
    if (p.type === 'transfer' && p.info?.source && p.info?.destination) {
      out.push({
        kind: 'sol', source: String(p.info.source), destination: String(p.info.destination),
        amountSol: Number(p.info.lamports ?? 0) / 1e9,
      });
    }
    if ((p.type === 'transfer' || p.type === 'transferChecked') && p.info?.source && p.info?.destination) {
      const amt = p.info.tokenAmount?.uiAmountString ?? p.info.amount;
      out.push({
        kind: 'token', source: String(p.info.source), destination: String(p.info.destination),
        amountUi: amt !== undefined ? Number(amt) : undefined,
        mint: p.info.mint ?? undefined,
        authority: p.info.authority ?? null,
      });
    }
  }
}

export function parseTxFlow(tx: any, signature: string): ParsedTxFlow {
  const msg = tx.transaction.message;
  const meta = tx.meta ?? {};
  const accountKeys: any[] = msg.accountKeys ?? [];
  const keyOf = (k: any) => (typeof k === 'string' ? k : String(k.pubkey));
  const loaded = meta.loadedAddresses ?? {};
  const keys: string[] = [
    ...accountKeys.map(keyOf),
    ...(loaded.writable ?? []),
    ...(loaded.readonly ?? []),
  ];
  const tokenByAcct = tokenDeltasByAccount(meta.preTokenBalances, meta.postTokenBalances, keys);

  const deltas: AccountDelta[] = keys.map((address, i) => ({
    address,
    solDeltaLamports: (meta.postBalances?.[i] ?? 0) - (meta.preBalances?.[i] ?? 0),
    tokenDeltas: tokenByAcct.get(i) ?? [],
  }));

  const transfers: ParsedTransfer[] = [];
  collectTransfers(msg.instructions ?? [], transfers);
  for (const inner of meta.innerInstructions ?? []) {
    collectTransfers(inner.instructions ?? [], transfers);
  }

  const feePayerIdx = accountKeys.findIndex((k) => (typeof k === 'object' && k.signer) || typeof k === 'string');
  return {
    signature,
    slot: tx.slot ?? null,
    blockTime: tx.blockTime ? new Date(tx.blockTime * 1000) : null,
    feePayer: feePayerIdx >= 0 ? keys[feePayerIdx] : null,
    feeSol: meta.fee !== undefined ? Number(meta.fee) / 1e9 : null,
    deltas,
    transfers,
    logMessages: (meta.logMessages ?? []) as string[],
  };
}

export async function classifyAccount(address: string): Promise<{
  kind: 'wallet' | 'token-account' | 'program-or-pool' | 'unknown';
  ownerProgram: string | null;
  tokenOwner: string | null;
  tokenMint: string | null;
}> {
  try {
    const res = await rpcCall<any>('getAccountInfo', [address, { encoding: 'jsonParsed' }]);
    const v = res?.value;
    if (!v) return { kind: 'unknown', ownerProgram: null, tokenOwner: null, tokenMint: null };
    const parsed = v.data?.parsed;
    if (parsed?.type === 'account') {
      return {
        kind: 'token-account', ownerProgram: v.owner ?? null,
        tokenOwner: parsed.info?.owner ?? null, tokenMint: parsed.info?.mint ?? null,
      };
    }
    if (v.owner === '11111111111111111111111111111111') {
      return { kind: 'wallet', ownerProgram: v.owner, tokenOwner: null, tokenMint: null };
    }
    return { kind: 'program-or-pool', ownerProgram: v.owner ?? null, tokenOwner: null, tokenMint: null };
  } catch {
    return { kind: 'unknown', ownerProgram: null, tokenOwner: null, tokenMint: null };
  }
}
