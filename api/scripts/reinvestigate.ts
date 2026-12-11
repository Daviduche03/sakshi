import { investigateCase } from '../src/modules/agent/service.js';
import { pool } from '../src/core/db/client.js';

const caseId = process.argv[2];
if (!caseId) throw new Error('usage: reinvestigate <caseId>');
const r = await investigateCase(caseId);
console.log(JSON.stringify(r, null, 1));
await pool.end();
