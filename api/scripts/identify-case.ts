import { identifyActorsForCase } from '../src/modules/actors/service.js';
import { pool } from '../src/core/db/client.js';

const caseId = process.argv[2];
if (!caseId) throw new Error('usage: identify-case <caseId>');
const rows = await identifyActorsForCase(caseId);
console.log(JSON.stringify(rows, null, 1));
await pool.end();
