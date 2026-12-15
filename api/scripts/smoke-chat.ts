import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.MODEL_API_KEY = 'test-key-not-real';
process.env.AI_MODEL = 'muse-ember-1.1';
// Pin DATABASE_URL to the local docker Postgres (unless already set) so the spec
// command works from the repo root as well as from api/.
process.env.DATABASE_URL ??= 'postgres://trace:trace@localhost:5434/trace';

const realFetch = globalThis.fetch.bind(globalThis);
let expectedCaseId = '';
let phase1Calls = 0;
let phase2Calls = 0;

// Stubbed model endpoint: stream:true gets an SSE completions stream,
// anything else on /chat/completions gets the phase-2 selection JSON.
// Localhost calls (this script's own HTTP client) delegate to real fetch.
(globalThis as any).fetch = async (url: string, init: any) => {
  const u = String(url);
  if (u.includes('/chat/completions')) {
    let bodyObj: any = {};
    try {
      bodyObj = JSON.parse(init?.body ?? '{}');
    } catch {}
    if (bodyObj?.stream === true) {
      phase1Calls += 1;
      const frame = (content: string) =>
        `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
      const all =
        `data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] })}\n\n` +
        frame('This case shows ') +
        frame('concentrated holders') +
        frame(' in the stored digest.') +
        'data: [DONE]\n\n';
      const enc = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          // Split mid-line across two enqueues to exercise line buffering.
          const cut = all.indexOf('concentrated') + 4;
          controller.enqueue(enc.encode(all.slice(0, cut)));
          controller.enqueue(enc.encode(all.slice(cut)));
          controller.close();
        },
      });
      return {
        ok: true,
        status: 200,
        body: stream,
        json: async () => ({}),
        text: async () => '',
      } as any;
    }
    phase2Calls += 1;
    const content = JSON.stringify({
      widgetTypes: ['case', 'token-chart', 'holders', 'not-a-widget'],
      actions: [
        { type: 'openCase', caseId: expectedCaseId, tab: 'findings' },
        { type: 'navigate', path: 'https://evil.example/phish' },
        { type: 'switchTab', tab: 'exit' },
      ],
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content } }] }),
      text: async () => '',
    } as any;
  }
  if (u.includes('127.0.0.1') || u.includes('localhost')) return realFetch(url, init);
  if (u.includes('coingecko')) {
    return {
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => 'stubbed: coingecko endpoint',
    } as any;
  }
  return realFetch(url, init);
};

const { db } = await import('../src/core/db/client.js');
const { cases } = await import('../src/core/db/schema.js');

const [row] = await db.select().from(cases).limit(1);
if (!row) {
  console.log('SKIP chat smoke: no cases in local DB');
  process.exit(0);
}
expectedCaseId = row.id;

const { createApp } = await import('../src/app.js');
const { config } = await import('../src/core/config.js');
const { validateChatResponse } = await import('../src/modules/chat/service.js');

function fail(msg: string): never {
  console.error('FAIL', msg);
  process.exit(1);
}

function parseSse(text: string): { event: string; data: any }[] {
  const events: { event: string; data: any }[] = [];
  for (const block of text.split(/\n\n+/)) {
    if (!block.trim()) continue;
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    let data: any;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch {
      fail(`unparseable SSE data in block: ${block.slice(0, 120)}`);
    }
    events.push({ event, data });
  }
  return events;
}

const app = createApp();
const server = app.listen(0);
await new Promise((r) => server.once('listening', r));
const port = (server.address() as any).port;
const base = `http://127.0.0.1:${port}`;
console.log('test server:', base, '| case:', row.id);

// Auth guard protects /api/chat — bootstrap a smoke session (registration
// is env-gated per call, so flipping it here is safe for this throwaway run).
process.env.ALLOW_REGISTRATION = '1';
async function smokeCookie(): Promise<string> {
  const creds = { username: 'smokechat', password: 'smoke-chat-pass-1' };
  const headers = { 'content-type': 'application/json', origin: base };
  const reg = await realFetch(`${base}/api/auth/register`, { method: 'POST', headers, body: JSON.stringify(creds) });
  if (reg.status === 201) return (reg.headers.get('set-cookie') ?? '').split(';')[0];
  const login = await realFetch(`${base}/api/auth/login`, { method: 'POST', headers, body: JSON.stringify(creds) });
  if (login.status !== 200) fail(`smoke auth bootstrap failed: register ${reg.status}, login ${login.status}`);
  return (login.headers.get('set-cookie') ?? '').split(';')[0];
}
const authCookie = await smokeCookie();

async function postChat(body: unknown) {
  const res = await realFetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'text/event-stream', cookie: authCookie },
    body: JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, text: await res.text() };
}

// --- model path: phase-1 stream + phase-2 selection (stubbed fetch) ---
const model = await postChat({
  caseId: row.id,
  messages: [
    { role: 'user', content: 'What happened here?' },
    { role: 'assistant', content: 'I will check the stored digest.' },
    { role: 'user', content: 'Show me the chart and the top holders.' },
  ],
});
if (model.status !== 200) fail(`model path status ${model.status}: ${model.text.slice(0, 200)}`);
if (!(model.headers.get('content-type') ?? '').includes('text/event-stream')) {
  fail(`model path content-type not event-stream: ${model.headers.get('content-type')}`);
}
if (!(model.headers.get('cache-control') ?? '').includes('no-cache')) {
  fail(`model path cache-control not no-cache: ${model.headers.get('cache-control')}`);
}
const events = parseSse(model.text);
const names = events.map((e) => e.event);
const reasoningEvents = events.filter((e) => e.event === 'reasoning');
const deltaTexts = events.filter((e) => e.event === 'delta').map((e) => e.data.text as string);
const assembled = deltaTexts.join('');
const widgetsEvent = events.find((e) => e.event === 'widgets');
const actionsEvent = events.find((e) => e.event === 'actions');
const doneEvent = events[events.length - 1];
console.log('event order:', names.join(' -> '));
console.log('reasoning:', JSON.stringify(reasoningEvents.map((e) => e.data)));
console.log('assembled reply:', assembled);
console.log('widgets:', (widgetsEvent?.data.widgets ?? []).map((w: any) => w.type).join(', '));
console.log('actions:', JSON.stringify(actionsEvent?.data.actions ?? []));
console.log(`model calls: phase1(stream)=${phase1Calls} phase2(select)=${phase2Calls}`);

if (names[0] !== 'reasoning' || reasoningEvents[0]?.data.tool !== 'getCaseDigest') {
  fail('first event should be reasoning getCaseDigest');
}
if (names[1] !== 'reasoning' || reasoningEvents[1]?.data.tool !== 'model') {
  fail('second event should be reasoning model');
}
if (reasoningEvents[1]?.data.summary !== 'muse-ember-1.1 is drafting') {
  fail(`model reasoning summary wrong: ${reasoningEvents[1]?.data.summary}`);
}
if (deltaTexts.length < 2) fail(`expected multiple deltas, got ${deltaTexts.length}`);
const EXPECTED_REPLY = 'This case shows concentrated holders in the stored digest.';
if (assembled !== EXPECTED_REPLY) fail(`assembled reply mismatch: ${JSON.stringify(assembled)}`);
const widgetsIdx = names.indexOf('widgets');
const actionsIdx = names.indexOf('actions');
const selectIdx = names.findIndex(
  (n, i) => n === 'reasoning' && events[i].data.tool === 'selectWidgets',
);
const lastDeltaIdx = names.lastIndexOf('delta');
if (selectIdx < 0 || !(lastDeltaIdx < selectIdx && selectIdx < widgetsIdx)) {
  fail('selectWidgets reasoning should come after deltas and before widgets');
}
if (!(widgetsIdx < actionsIdx)) fail('widgets event should precede actions event');
if (doneEvent?.event !== 'done') fail('last event should be done');
if (doneEvent.data.reply !== assembled) fail('done reply should equal assembled deltas');
if (names.includes('error')) fail('unexpected error event in model path');
if (phase1Calls !== 1 || phase2Calls !== 1) {
  fail(`expected 1 phase1 + 1 phase2 call, got ${phase1Calls}/${phase2Calls}`);
}

const widgets: any[] = widgetsEvent?.data.widgets ?? [];
const actions: any[] = actionsEvent?.data.actions ?? [];
const WIDGET_WHITELIST = new Set([
  'case',
  'token-chart',
  'price-changes',
  'actor',
  'findings',
  'holders',
  'exit',
]);
if (widgets.length > 3) fail('more than 3 widgets');
for (const w of widgets) {
  if (!WIDGET_WHITELIST.has(w.type)) fail(`widget type not whitelisted: ${w.type}`);
  if (!w.data || typeof w.data !== 'object') fail(`widget ${w.type} not filled`);
}
const caseWidget = widgets.find((w) => w.type === 'case');
if (!caseWidget) fail('case widget missing in model path');
if (caseWidget.data.caseId !== row.id) fail('case widget caseId mismatch');
const chartWidget = widgets.find((w) => w.type === 'token-chart');
if (chartWidget) {
  if (!Array.isArray(chartWidget.data.candles) || chartWidget.data.candles.length === 0) {
    fail('token-chart candles empty');
  }
  if (chartWidget.data.candles.length > 120) fail('token-chart candles > 120');
  for (const c of chartWidget.data.candles) {
    if (
      typeof c.t !== 'number' ||
      typeof c.o !== 'number' ||
      typeof c.h !== 'number' ||
      typeof c.l !== 'number' ||
      typeof c.c !== 'number' ||
      typeof c.v !== 'number'
    ) {
      fail('token-chart candle shape wrong');
      break;
    }
  }
}
const holdersWidget = widgets.find((w) => w.type === 'holders');
if (holdersWidget && holdersWidget.data.items.length > 5) fail('holders > 5');
if (actions.length > 2) fail('more than 2 actions');
if (actions[0]?.type !== 'openCase') fail('expected sanitized openCase action first');
if (actions[0]?.caseId !== row.id) fail('openCase action caseId mismatch');
if (actions[0]?.tab !== 'findings') fail('expected openCase tab findings');
if (actions[1]?.type !== 'switchTab' || actions[1]?.tab !== 'exit') {
  fail('expected switchTab exit action second (evil navigate dropped)');
}
const assembledResponse = {
  reply: doneEvent.data.reply,
  reasoning: reasoningEvents.map((e) => e.data),
  widgets,
  actions,
};
if (!validateChatResponse(assembledResponse)) fail('streamed assembly failed validateChatResponse');
if (!validateChatResponse({ reply: doneEvent.data.reply, widgets, actions })) {
  fail('streamed assembly without reasoning failed validateChatResponse');
}
console.log('PASS model path: reasoning -> deltas -> selectWidgets -> widgets -> actions -> done');

// --- no-key fallback path ---
(config as any).aiApiKey = '';
const fb = await postChat({
  caseId: row.id,
  messages: [{ role: 'user', content: 'Summarize this case' }],
});
if (fb.status !== 200) fail(`fallback status ${fb.status}: ${fb.text.slice(0, 200)}`);
const fbEvents = parseSse(fb.text);
const fbNames = fbEvents.map((e) => e.event);
const fbReasoning = fbEvents.filter((e) => e.event === 'reasoning').map((e) => e.data);
const fbDeltas = fbEvents.filter((e) => e.event === 'delta').map((e) => e.data.text as string);
const fbWidgets = fbEvents.find((e) => e.event === 'widgets')?.data.widgets ?? [];
const fbActions = fbEvents.find((e) => e.event === 'actions')?.data.actions ?? [];
const fbDone = fbEvents[fbEvents.length - 1];
console.log('fallback events:', fbNames.join(' -> '));
console.log('fallback reply:', fbDeltas.join(''));
if (
  !fbReasoning.some(
    (r: any) => r.tool === 'fallback' && r.summary === 'AI unavailable — deterministic summary',
  )
) {
  fail('fallback reasoning missing');
}
if (fbReasoning.some((r: any) => r.tool === 'model')) fail('fallback should not emit model reasoning');
if (fbDeltas.length !== 1) fail(`fallback should emit a single delta, got ${fbDeltas.length}`);
if (fbDone?.event !== 'done' || fbDone.data.reply !== fbDeltas[0]) {
  fail('fallback done reply should equal the single delta');
}
if (!fbWidgets.some((w: any) => w.type === 'case')) fail('fallback missing case widget');
if (!Array.isArray(fbActions) || fbActions.length !== 0) fail('fallback actions should be []');
if (row.headline && !fbDeltas[0].includes(row.headline)) {
  fail('fallback reply missing headline');
}
if (phase1Calls !== 1 || phase2Calls !== 1) fail('no-key fallback must not call the model');
console.log('PASS fallback path: fallback reasoning + single delta + done');

// --- pre-stream errors stay plain JSON ---
const unknown = await postChat({
  caseId: '00000000-0000-0000-0000-000000000000',
  messages: [{ role: 'user', content: 'hi' }],
});
if (unknown.status !== 404) fail(`unknown caseId status ${unknown.status}, expected 404`);
if ((unknown.headers.get('content-type') ?? '').includes('text/event-stream')) {
  fail('unknown caseId must not be event-stream');
}
try {
  const j = JSON.parse(unknown.text);
  if (typeof j.error !== 'string' || !j.error) fail('404 body should be {error}');
} catch {
  fail('404 body should be JSON {error}');
}
const badBody = await postChat({ messages: [{ role: 'assistant', content: 'hi' }] });
if (badBody.status !== 400) fail(`bad body status ${badBody.status}, expected 400`);
if ((badBody.headers.get('content-type') ?? '').includes('text/event-stream')) {
  fail('bad body must not be event-stream');
}
console.log('PASS error contract: 404 unknown case / 400 bad body as pre-stream JSON');

server.close();
// Clean up the bootstrap smoke user so local registration stays open
// for the real operator (otherwise the DB is left with a junk account).
try {
  const { users } = await import('../src/core/db/schema.js');
  const { eq } = await import('drizzle-orm');
  await db.delete(users).where(eq(users.username, 'smokechat'));
} catch {}
console.log('PASS chat smoke: streaming model path + no-key fallback OK (stubbed endpoint)');
process.exit(0);
