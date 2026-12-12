import { backfillEmbeddings, searchCasesByText } from '../src/modules/embeddings/service.js';
import { pool } from '../src/core/db/client.js';

const r = await backfillEmbeddings();
console.log('backfill:', r);
const q = process.argv[2] ?? 'the wallet that dumped the Black Bull token';
const hits = await searchCasesByText(q, 3);
console.log(`semantic search for "${q}":`);
for (const h of hits) console.log(`  ${h.score.toFixed(3)} ${h.kind} ${h.subjectId.slice(0, 12)}… ${h.headline ?? ''}`);
await pool.end();
