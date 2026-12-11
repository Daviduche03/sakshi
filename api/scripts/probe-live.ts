import { config } from '../src/core/config.js';
import { getToken, getTopHolders } from '../src/modules/providers/coingecko.js';

const MINT = process.argv[2] ?? '9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump';

async function rpcAccountInfo(addr: string) {
  const res = await fetch(config.solanaRpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'getAccountInfo',
      params: [addr, { encoding: 'jsonParsed' }],
    }),
  });
  const j: any = await res.json();
  const v = j.result?.value;
  if (!v) return { exists: false };
  return {
    exists: true,
    ownerProgram: v.owner,
    parsedProgram: v.data?.program,
    parsedType: v.data?.parsed?.type,
    tokenMint: v.data?.parsed?.info?.mint,
    tokenOwner: v.data?.parsed?.info?.owner,
    balance: v.data?.parsed?.info?.tokenAmount?.uiAmountString,
  };
}

const tok = await getToken(MINT);
console.log('token:', tok.symbol, tok.name, 'price', tok.priceUsd);
for (const p of tok.pools.slice(0, 3)) {
  console.log(' pool:', p.poolAddress.slice(0, 8), 'dex=', p.dex, 'reserve=', p.reserveUsd,
    'created=', p.poolCreatedAt?.toISOString(), 'baseMint=', p.baseMint?.slice(0, 8),
    'quoteMint=', p.quoteMint?.slice(0, 8), 'baseBal=', p.baseTokenBalance, 'quoteBal=', p.quoteTokenBalance);
}
const topPool = [...tok.pools].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0];
try {
  const { holders } = await getTopHolders(MINT);
  console.log(`top holders returned: ${holders.length}`);
  const samples = holders.slice(0, 3);
  for (const h of samples) {
    const info = await rpcAccountInfo(h.address);
    console.log(' holder:', h.address.slice(0, 10), 'pct=', h.pctSupply, 'label=', h.label, '-> RPC:', JSON.stringify(info));
  }
  if (topPool) {
    console.log(' pool addr is among holders?', holders.some((h) => h.address === topPool.poolAddress));
    console.log(' pool RPC:', JSON.stringify(await rpcAccountInfo(topPool.poolAddress)));
  }
} catch (e) {
  console.log('top_holders FAILED:', e instanceof Error ? e.message : e);
}
