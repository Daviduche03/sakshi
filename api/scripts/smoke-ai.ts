process.env.MODEL_API_KEY = 'test-key-not-real';
process.env.AI_MODEL = 'muse-ember-1.1';

const calls: any[] = [];
(globalThis as any).fetch = async (url: string, init: any) => {
  calls.push({ url, body: JSON.parse(init.body) });
  const isTrace = url.includes('chat/completions') && init.body.includes('extracted') || init.body.includes('forwardHops');
  const content = isTrace
    ? JSON.stringify({
        title: '340 SOL moved to one wallet in a single transaction',
        narrative: 'Wallet AAA gained 340 SOL while pool vault BBB lost 340 SOL. Who AAA is and why remains unresolved from flow alone.',
        keyQuestions: ['Where did AAA send the SOL next?'],
      })
    : JSON.stringify({
        headline: 'TEST: concentrated holders',
        summary: 'Observed: one wallet holds 49% of supply. Inferred: possible insider allocation. Automated observations needing human review.',
        findingOrder: ['f2', 'BOGUS-ID', 'f1'],
        uncertainties: ['top holders capped'],
      });
  return {
    ok: true, status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
    text: async () => '',
  } as any;
};

const { summarizeCase, narrateTrace } = await import('../src/modules/agent/ai.js');

const out = await summarizeCase({
  symbol: 'TEST', mint: 'Mint1111111111111111111111111111111111', score: 15,
  findings: [
    { id: 'f1', code: 'CONCENTRATION', kind: 'observed', message: 'Top holder 49%', evidenceRefs: [{ type: 'wallet', ref: 'AAA' }] },
    { id: 'f2', code: 'CONCENTRATION', kind: 'inferred', message: 'Possible insider allocation', evidenceRefs: [] },
  ],
  missingData: ['top holders capped at 10 on this key'],
});
console.log('headline:', out.headline);
console.log('findingOrder (bogus filtered):', out.findingOrder);
if (out.findingOrder.includes('BOGUS-ID')) { console.error('FAIL bogus id survived'); process.exit(1); }
if (out.findingOrder[0] !== 'f2') { console.error('FAIL order'); process.exit(1); }

const narr = await narrateTrace({ signature: 'sig', totalSolExtracted: 340, forwardHops: [] } as any);
console.log('narrative title:', narr.title);
if (!narr.title.includes('340')) { console.error('FAIL narrative'); process.exit(1); }

const first = calls[0];
console.log('endpoint:', first.url);
console.log('model:', first.body.model, '| temp:', first.body.temperature, '| msgs:', first.body.messages.length);
console.log('PASS ai smoke: grounding filter + trace narrative shape OK (stubbed endpoint)');
