import { createHash } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import { cases, tokens, walletActivity, wallets } from '../../core/db/schema.js';
import { getWalletFundingRpc } from '../providers/funding.js';
import { getToken } from '../providers/coingecko.js';
import { classifyAccount, getTransactionParsed, parseTxFlow, rpcCall } from './flow.js';
import type {
  ClassifiedAccount,
  ForwardHop,
  TransactionTraceReport,
  WalletProfileReport,
} from './types.js';

const short = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/**
 * Transaction tracing (v1): reconstruct value flow of one transaction from balance
 * deltas, identify extractors, then follow top extractors' next outgoing
 * transactions (forward tracing). Everything is observed balance movement;
 * intent (hack vs legitimate withdrawal) is never asserted — SLERF and the
 * a documented contested withdrawal show identical shapes with opposite meanings.
 */
export async function traceTransaction(
  signature: string,
  opts: { maxBeneficiaries?: number; forwardPerWallet?: number } = {},
): Promise<TransactionTraceReport> {
  const maxBen = opts.maxBeneficiaries ?? 5;
  const forwardPerWallet = opts.forwardPerWallet ?? 3;
  const tx = await getTransactionParsed(signature);
  if (!tx) {
    throw new Error('transaction not found on this RPC (unknown signature, or pruned from public RPC history)');
  }
  const flow = parseTxFlow(tx, signature);
  const solDeltas = flow.deltas
    .map((d) => ({ address: d.address, sol: d.solDeltaLamports / 1e9 }))
    .filter((d) => d.sol !== 0)
    .sort((a, b) => b.sol - a.sol);
  const gainers = solDeltas.filter((d) => d.sol > 0.0001);
  const losers = solDeltas.filter((d) => d.sol < -0.0001);
  const totalSolExtracted = gainers.reduce((s, g) => s + g.sol, 0);

  // Token movers: loser account -> gainer account per mint (balance deltas)
  const tokenMovers: TransactionTraceReport['tokenMovers'] = [];
  const mints = new Set<string>();
  for (const d of flow.deltas) for (const td of d.tokenDeltas) mints.add(td.mint);
  for (const mint of mints) {
    const ins: { owner: string; amt: number }[] = [];
    const outs: { owner: string; amt: number }[] = [];
    for (const d of flow.deltas) {
      for (const td of d.tokenDeltas) {
        if (td.mint !== mint) continue;
        const who = td.owner ?? td.account;
        if (td.deltaUi > 0) ins.push({ owner: who, amt: td.deltaUi });
        else outs.push({ owner: who, amt: -td.deltaUi });
      }
    }
    for (const o of outs.slice(0, 3)) {
      for (const i of ins.slice(0, 3)) {
        tokenMovers.push({ mint, from: o.owner, to: i.owner, deltaUi: Math.min(o.amt, i.amt) });
      }
    }
  }

  // Classify top gainers/losers (bounded RPC calls)
  const classifyMany = async (addrs: string[]): Promise<Map<string, ClassifiedAccount>> => {
    const m = new Map<string, ClassifiedAccount>();
    for (const a of addrs.slice(0, 10)) {
      const c = await classifyAccount(a);
      m.set(a, { address: a, ...c });
    }
    return m;
  };
  const gAddrs = gainers.slice(0, maxBen).map((g) => g.address);
  const lAddrs = losers.slice(0, 5).map((l) => l.address);
  const gClass = await classifyMany(gAddrs);
  const lClass = await classifyMany(lAddrs);

  // Forward hops: next outgoing txs of top SOL extractors after this tx.
  const forwardHops: ForwardHop[] = [];
  const forwardErrors: string[] = [];
  const incidentTs = flow.blockTime ? Math.floor(+flow.blockTime / 1000) : null;
  for (const g of gainers.slice(0, 3)) {
    try {
      // Page signature history back until we pass the incident time — the
      // most-recent page alone can be months/years of activity later.
      const sigs: any[] = [];
      let before: string | undefined;
      let reachedIncident = incidentTs === null;
      for (let page = 0; page < 20; page++) {
        const batch = await rpcCall<any[]>('getSignaturesForAddress', [
          g.address, { limit: 1000, ...(before ? { before } : {}) },
        ]);
        if (!batch?.length) break;
        sigs.push(...batch);
        before = batch[batch.length - 1].signature;
        const oldestTs = batch[batch.length - 1].blockTime;
        if (incidentTs !== null && oldestTs && oldestTs < incidentTs - 60) { reachedIncident = true; break; }
        if (batch.length < 1000) { reachedIncident = true; break; }
      }
      if (!reachedIncident) {
        forwardErrors.push(`${short(g.address)}: paged ${sigs.length} signatures and did not reach the incident window — forward hops after it are not shown (fresh attacker wallets have short histories and trace fully).`);
        continue;
      }
      const candidates = sigs
        .filter((s) => s.signature !== signature && !s.err && s.blockTime && (incidentTs === null || s.blockTime >= incidentTs - 60))
        .sort((a, b) => a.blockTime - b.blockTime);
      let hops = 0;
      let scanned = 0;
      for (const c of candidates) {
        if (hops >= forwardPerWallet || scanned >= 25) break;
        scanned++;
        try {
          const htx = await getTransactionParsed(c.signature);
          if (!htx) continue;
          const hflow = parseTxFlow(htx, c.signature);
          const me = hflow.deltas.find((d) => d.address === g.address);
          const sentSol = me && me.solDeltaLamports < -1_000_000 ? -me.solDeltaLamports / 1e9 : null;
          const tokenOut = (me?.tokenDeltas ?? []).filter((td) => td.deltaUi < 0);
          if (!sentSol && !tokenOut.length) continue; // didn't send value here
          const dests = hflow.deltas
            .filter((d) => d.solDeltaLamports > 1_000_000)
            .sort((a, b) => b.solDeltaLamports - a.solDeltaLamports)
            .slice(0, 3);
          const edges: ForwardHop['edges'] = [];
          for (const d of dests) {
            const cls = await classifyAccount(d.address).catch(() => null);
            edges.push({
              to: d.address, endpoint: cls ? { address: d.address, ...cls } : null,
              solAmount: d.solDeltaLamports / 1e9, tokenAmount: null, mint: null,
            });
          }
          for (const td of tokenOut.slice(0, 2)) {
            const dest = hflow.deltas.find((x) => x.tokenDeltas.some((t) => t.mint === td.mint && t.deltaUi > 0));
            if (dest) {
              const got = dest.tokenDeltas.find((t) => t.mint === td.mint);
              edges.push({
                to: got?.owner ?? dest.address, endpoint: null,
                solAmount: null, tokenAmount: got ? Math.abs(got.deltaUi) : Math.abs(td.deltaUi), mint: td.mint,
              });
            }
          }
          if (!edges.length && sentSol) {
            edges.push({ to: '(value left via program accounts in this tx)', endpoint: null, solAmount: sentSol, tokenAmount: null, mint: null });
          }
          forwardHops.push({
            fromWallet: g.address, signature: c.signature,
            blockTime: c.blockTime ? new Date(c.blockTime * 1000).toISOString() : null,
            edges,
          });
          hops++;
        } catch (e) {
          forwardErrors.push(`${short(g.address)} tx ${c.signature.slice(0, 12)}…: ${e instanceof Error ? e.message : e}`);
        }
      }
    } catch (e) {
      forwardErrors.push(`${short(g.address)} signature history: ${e instanceof Error ? e.message : e}`);
    }
  }

  return {
    kind: 'transaction',
    signature,
    slot: flow.slot,
    blockTime: flow.blockTime?.toISOString() ?? null,
    feePayer: flow.feePayer,
    summary: {
      totalSolExtracted,
      topExtractor: gainers[0] ? { address: gainers[0].address, solDelta: gainers[0].sol } : null,
      topSource: losers[losers.length - 1] ? { address: losers[losers.length - 1].address, solDelta: losers[losers.length - 1].sol } : null,
      tokenMintsMoved: [...mints],
    },
    solGainers: gainers.slice(0, 10).map((g) => ({ address: g.address, solDelta: g.sol, endpoint: gClass.get(g.address) ?? null })),
    solLosers: losers.slice(0, 10).map((l) => ({ address: l.address, solDelta: l.sol, endpoint: lClass.get(l.address) ?? null })),
    tokenMovers: tokenMovers.slice(0, 20),
    parsedTransfers: flow.transfers.slice(0, 30),
    forwardHops,
    forwardErrors,
    method: 'Balance-delta reconstruction from pre/post balances (jsonParsed RPC) + parsed instruction transfers where exposed. Forward hops follow each top extractor\u2019s next value-sending transactions. Intent is not asserted.',
    generatedAt: new Date().toISOString(),
  };
}


const B58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function bs58decode(s: string): Buffer {
  const bytes: number[] = [];
  for (const ch of s) {
    let carry = B58_ALPHABET.indexOf(ch);
    if (carry < 0) throw new Error('invalid base58');
    for (let i = bytes.length - 1; i >= 0; i--) {
      carry += 58 * bytes[i];
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) { bytes.unshift(carry & 0xff); carry >>= 8; }
  }
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  return Buffer.concat([Buffer.alloc(zeros), Buffer.from(bytes)]);
}
function bs58encode(bytes: Buffer): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += 256 * digits[j];
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) { digits.push(carry % 58); carry = Math.floor(carry / 58); }
  }
  return '1'.repeat(zeros) + digits.reverse().map((d) => B58_ALPHABET[d]).join('');
}
function modpowBig(base: bigint, exp: bigint, mod: bigint): bigint {
  let r = 1n; let b = ((base % mod) + mod) % mod;
  while (exp > 0n) { if (exp & 1n) r = (r * b) % mod; b = (b * b) % mod; exp >>= 1n; }
  return r;
}
/** True if the 32 bytes are a valid ed25519 point (i.e. NOT a PDA). */
function isOnCurveEd25519(bytes: Buffer): boolean {
  const P = (1n << 255n) - 19n;
  const D = (((-121665n * 121666n ** (P - 2n)) % P) + P) % P;
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? bytes[i] & 0x7f : bytes[i]);
  const y2 = (y * y) % P;
  const u = (y2 - 1n + P) % P;
  const v = (D * y2 + 1n) % P;
  const x2 = (u * modpowBig(v, P - 2n, P)) % P;
  if (x2 === 0n) return true;
  return modpowBig(x2, (P - 1n) / 2n, P) === 1n;
}
/**
 * On-chain token name/symbol via the Metaplex metadata PDA. Fallback for
 * mints CoinGecko does not index, so balance rows can say what the token
 * is. Returns nulls when no metadata account exists.
 */
async function fetchTokenMetadata(mint: string): Promise<{ name: string | null; symbol: string | null }> {
  try {
    const programId = bs58decode('metaqbxxUerdRxHxFeLjQaYjf4cLBjFZRwtRQfhexG98f');
    const mintBytes = bs58decode(mint);
    for (let bump = 255; bump >= 0; bump--) {
      const hash = createHash('sha256');
      hash.update(Buffer.from('metadata'));
      hash.update(programId);
      hash.update(mintBytes);
      hash.update(Buffer.from([bump]));
      hash.update(programId);
      hash.update(Buffer.from('ProgramDerivedAddress'));
      const pda = hash.digest();
      if (isOnCurveEd25519(pda)) continue;
      const acc: any = await rpcCall('getAccountInfo', [bs58encode(pda), { encoding: 'base64' }]).catch(() => null);
      const dataB64 = acc?.value?.data?.[0];
      if (!dataB64) return { name: null, symbol: null };
      const buf = Buffer.from(dataB64, 'base64');
      if (buf.length < 69) return { name: null, symbol: null };
      const nameLen = buf.readUInt32LE(65);
      const name = buf.subarray(69, 69 + nameLen).toString('utf8');
      const symOff = 69 + nameLen;
      if (buf.length < symOff + 4) return { name: name || null, symbol: null };
      const symLen = buf.readUInt32LE(symOff);
      const symbol = buf.subarray(symOff + 4, symOff + 4 + symLen).toString('utf8');
      return { name: name || null, symbol: symbol || null };
    }
  } catch {}
  return { name: null, symbol: null };
}

export async function walletProfile(address: string): Promise<WalletProfileReport> {
  // Funding: DB cache first (permanent, from rug investigations), else RPC fallback.
  const [dbRow] = await db.select().from(wallets).where(eq(wallets.address, address));
  let funding: WalletProfileReport['funding'] = null;
  if (dbRow && (dbRow.fundingRaw || dbRow.fundedBy)) {
    funding = {
      fundedBy: dbRow.fundedBy, fundedAt: dbRow.fundedAt?.toISOString() ?? null,
      amountSol: dbRow.fundedAmountSol ? Number(dbRow.fundedAmountSol) : null,
      truncated: false, source: 'db_cache',
    };
  } else {
    try {
      const f = await getWalletFundingRpc(address);
      funding = {
        fundedBy: f.fundedBy, fundedAt: f.fundedAt?.toISOString() ?? null,
        amountSol: f.fundedAmountSol, truncated: f.truncated, source: 'solana_rpc',
      };
    } catch {
      funding = { fundedBy: null, fundedAt: null, amountSol: null, truncated: false, source: 'unavailable (RPC error, often public-RPC 429)' };
    }
  }

  let solBalance: number | null = null;
  let existsOnChain = false;
  let topTokenBalances: WalletProfileReport['topTokenBalances'] = [];
  try {
    const info = await rpcCall<any>('getAccountInfo', [address, { encoding: 'base58' }]);
    if (info?.value) { existsOnChain = true; solBalance = info.value.lamports / 1e9; }
  } catch {}
  try {
    const programs = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEB'];
    const all: any[] = [];
    for (const programId of programs) {
      try {
        const accounts = await rpcCall<any>('getTokenAccountsByOwner', [
          address, { programId }, { encoding: 'jsonParsed' },
        ]);
        all.push(...((accounts?.value ?? []) as any[]));
      } catch {}
    }
    const rawBalances = all
      .map((a) => ({
        mint: a.account.data.parsed.info.mint as string,
        amountUi: Number(a.account.data.parsed.info.tokenAmount.uiAmountString ?? 0),
      }))
      .filter((t) => t.amountUi > 0)
      .sort((a, b) => b.amountUi - a.amountUi)
      .slice(0, 10);
    // Enrich with symbol/name/USD value so rows are readable ("8.0B WOLF
    // · $12,400") instead of bare mint addresses and raw amounts.
    topTokenBalances = await Promise.all(rawBalances.map(async (b) => {
      try {
        const info = await getToken(b.mint);
        if (!info.symbol) {
          const meta = await fetchTokenMetadata(b.mint);
          return {
            ...b,
            symbol: meta.symbol, name: info.name ?? meta.name, priceUsd: info.priceUsd,
            valueUsd: info.priceUsd != null ? info.priceUsd * b.amountUi : null,
          };
        }
        return {
          ...b,
          symbol: info.symbol, name: info.name, priceUsd: info.priceUsd,
          valueUsd: info.priceUsd != null ? info.priceUsd * b.amountUi : null,
        };
      } catch {
        const meta = await fetchTokenMetadata(b.mint);
        return { ...b, symbol: meta.symbol, name: meta.name, priceUsd: null, valueUsd: null };
      }
    }));
    topTokenBalances.sort((a, b2) => (b2.valueUsd ?? -1) - (a.valueUsd ?? -1));
  } catch {}

  // DB links (cross-case memory, v1)
  const fundedByMe = (await db.select({ address: wallets.address }).from(wallets).where(eq(wallets.fundedBy, address))).map((r) => r.address);
  let siblings: string[] = [];
  if (funding?.fundedBy) {
    siblings = (await db.select({ address: wallets.address }).from(wallets)
      .where(eq(wallets.fundedBy, funding.fundedBy))).map((r) => r.address).filter((a) => a !== address);
  }
  const acts = await db.select().from(walletActivity).where(eq(walletActivity.wallet, address));
  const caseMap = new Map<string, { caseId: string; tokenMint: string; symbol: string | null; score: number; status: string; roles: string[] }>();
  for (const a of acts) {
    const rows = await db.select().from(cases).where(eq(cases.tokenMint, a.tokenMint)).orderBy(desc(cases.updatedAt)).limit(1);
    const c = rows[0];
    if (!c) continue;
    const prev = caseMap.get(c.id);
    if (prev) { if (!prev.roles.includes(a.role)) prev.roles.push(a.role); }
    else caseMap.set(c.id, { caseId: c.id, tokenMint: a.tokenMint, symbol: null, score: c.score, status: c.status, roles: [a.role] });
  }
  // fill symbols
  for (const entry of caseMap.values()) {
    const [t] = await db.select({ symbol: tokens.symbol }).from(tokens).where(eq(tokens.mint, entry.tokenMint));
    entry.symbol = t?.symbol ?? entry.tokenMint.slice(0, 6);
  }

  let recentSignatures: WalletProfileReport['recentSignatures'] = [];
  try {
    const sigs = await rpcCall<any[]>('getSignaturesForAddress', [address, { limit: 20 }]);
    const base = (sigs ?? []).map((s) => ({
      signature: s.signature,
      blockTime: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
      err: Boolean(s.err),
      kind: 'transaction',
      solDeltaSol: null as number | null,
      counterparty: null as string | null,
    }));
    // Enrich the first 8 with what each transaction actually did for this
    // wallet: kind, this wallet's SOL delta, biggest counterparty. A bare
    // signature list tells the reader nothing.
    const SWAP_PROGRAMS = new Set([
      'JUP6LkbZbjS1jRKwbDPNZqfLQLqLmkSC88hScgx9JkN', // Jupiter v6
      '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp', // Raydium AMM
      '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', // pump.fun
      'pAMMBay6oce8Be9eb63h3TSU2T6AWi1QAHc9x94zVDb', // pump.fun AMM
    ]);
    await Promise.all(base.slice(0, 8).map(async (s) => {
      try {
        const tx = await rpcCall<any>('getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
        if (!tx?.meta) return;
        const keys: string[] = (tx.transaction?.message?.accountKeys ?? []).map((k: any) => (typeof k === 'string' ? k : k.pubkey));
        const idx = keys.indexOf(address);
        if (idx >= 0) {
          s.solDeltaSol = ((tx.meta.postBalances?.[idx] ?? 0) - (tx.meta.preBalances?.[idx] ?? 0)) / 1e9;
          let bestAbs = 0;
          keys.forEach((k: string, i: number) => {
            if (i === idx) return;
            const d = Math.abs(((tx.meta.postBalances?.[i] ?? 0) - (tx.meta.preBalances?.[i] ?? 0)) / 1e9);
            if (d > bestAbs) { bestAbs = d; s.counterparty = k; }
          });
          if (bestAbs < 0.000001) s.counterparty = null;
        }
        const ixs: any[] = [
          ...(tx.transaction?.message?.instructions ?? []),
          ...((tx.meta.innerInstructions ?? []) as any[]).flatMap((g: any) => g.instructions ?? []),
        ];
        if (s.err) s.kind = 'failed transaction';
        else if (ixs.some((ix) => SWAP_PROGRAMS.has(ix.programId) || String(ix.parsed?.type ?? '').includes('swap'))) s.kind = 'swap';
        else if (ixs.some((ix) => ix.program === 'system' && ix.parsed?.type === 'transfer')) s.kind = 'SOL transfer';
        else if (ixs.some((ix) => ix.program === 'spl-token' || ix.programId === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' || ix.programId === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEB')) s.kind = 'token transfer';
        else if (ixs.some((ix) => ix.program === 'vote')) s.kind = 'vote';
      } catch {}
    }));
    recentSignatures = base;
  } catch {}

  return {
    kind: 'wallet', address, existsOnChain, solBalance, funding, topTokenBalances,
    dbLinks: { fundedByMe, siblingsViaFunder: siblings, cases: [...caseMap.values()] },
    recentSignatures,
    generatedAt: new Date().toISOString(),
  };
}
