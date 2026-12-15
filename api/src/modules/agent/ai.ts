import { config, hasAiKey } from '../../core/config.js';

/**
 * AI layer (Muse Ember 1.1 via any OpenAI-compatible endpoint).
 *
 * Trust boundary — the whole design in one paragraph: deterministic code
 * fetches, counts, clusters, scores, and records evidence. The model ONLY
 * explains what code already found (headline/summary/narrative) and lists
 * uncertainties. It receives finding ids and trace figures as its entire
 * world, its output is shape-validated and id-filtered, and any failure
 * falls back to deterministic templates. The model cannot create a finding,
 * a wallet link, or a number that is not in its input.
 */

export interface FindingForAi {
  id: string;
  code: string;
  kind: 'observed' | 'inferred';
  message: string;
  evidenceRefs: { type: string; ref: string }[];
}

export interface CaseSummaryAi {
  headline: string;
  summary: string;
  findingOrder: string[];
  uncertainties: string[];
}

export interface TraceNarrativeAi {
  title: string;
  narrative: string;
  keyQuestions: string[];
}

async function postChatMessage(bodyBase: Record<string, unknown>): Promise<any> {
  if (!hasAiKey()) {
    throw new Error('AI API key not set (AI_API_KEY or MODEL_API_KEY in repo-root .env)');
  }
  const url = `${config.aiBaseUrl}/chat/completions`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60_000);
      const res = await fetch(url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.aiApiKey}`,
        },
        body: JSON.stringify({
          model: config.aiModel,
          temperature: 0.2,
          reasoning_effort: 'low',
          ...bodyBase,
        }),
      }).finally(() => clearTimeout(timer));
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`AI endpoint ${res.status}: ${(await res.text()).slice(0, 300)}`);
      }
      if (!res.ok) throw new Error(`AI endpoint ${res.status}: ${(await res.text()).slice(0, 400)}`);
      const json: any = await res.json();
      return json?.choices?.[0]?.message ?? {};
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!/429|5\d\d|abort|rate/i.test(msg) || attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function chatJson<T>(system: string, user: unknown): Promise<T> {
  const msg = await postChatMessage({
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify(user) },
    ],
  });
  return parseJsonLoose<T>(msg.content ?? '');
}

export interface ToolCallRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export async function chatWithTools(
  messages: unknown[],
  tools: unknown[],
): Promise<{ content: string | null; toolCalls: ToolCallRequest[] }> {
  const msg = await postChatMessage({ messages, tools, tool_choice: 'auto' });
  const toolCalls: ToolCallRequest[] = [];
  for (const tc of msg.tool_calls ?? []) {
    const name = tc?.function?.name;
    if (!name || !tc?.id) continue;
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function.arguments ?? '{}');
    } catch {
      args = { _raw: String(tc.function.arguments ?? '').slice(0, 300) };
    }
    toolCalls.push({ id: String(tc.id), name: String(name), args });
  }
  return { content: msg.content ?? null, toolCalls };
}

function parseJsonLoose<T>(content: string): T {
  try {
    return JSON.parse(content) as T;
  } catch {}
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(content.slice(start, end + 1)) as T;
  }
  throw new Error(`AI response was not JSON: ${content.slice(0, 200)}`);
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}
function cleanStrArray(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => typeof x === 'string').map((x) => (x as string).trim().slice(0, maxLen)).filter(Boolean).slice(0, maxItems);
}

const CASE_SYSTEM = `You are the explaining layer of TRACE, a Solana rug-investigation agent.
You receive ONLY the findings listed in the input (with ids), the token symbol, the numeric risk score, and a list of data gaps.
Rules:
- Write a headline (max 110 chars) and a plain-English summary (max 600 chars) using ONLY the provided findings. Never invent wallets, amounts, dates, or people not in the input.
- Never name or accuse a person. Describe wallets and transactions.
- Refer to wallets by role or reported name only - NEVER paste wallet addresses (full or shortened) into sentences. Round percentages to 1 decimal and money to whole dollars.
- Keep observed facts and inferred hypotheses clearly separated in the summary.
- findingOrder: reorder the provided finding ids by importance (most damaging first). Use only ids from the input.
- uncertainties: list what could not be checked (from missingData) in plain English, max 4 items.
- webEvidence (when present) is reported web coverage with source tiers (primary=investigator firms, reporting=major news, social=unvetted posts). You may mention an identity ONLY as attributed reporting (e.g. 'reported by Bubblemaps') and only if listed in webEvidence; never present a reported identity as established fact.
- Mention that findings are automated observations needing human review in one short clause of the summary.
Respond with ONLY a JSON object: {"headline": string, "summary": string, "findingOrder": string[], "uncertainties": string[]}.`;

export async function summarizeCase(input: {
  symbol: string | null;
  mint: string;
  score: number;
  findings: FindingForAi[];
  missingData: string[];
  webEvidence?: { title: string | null; url: string; tier: string }[];
}): Promise<CaseSummaryAi> {
  const raw = await chatJson<any>(CASE_SYSTEM, input);
  const known = new Set(input.findings.map((f) => f.id));
  const headline = cleanStr(raw?.headline, 110);
  const summary = cleanStr(raw?.summary, 900);
  if (!headline || !summary) throw new Error('AI summary failed validation (empty headline/summary)');
  const findingOrder = cleanStrArray(raw?.findingOrder, 50, 64).filter((id) => known.has(id));
  return {
    headline,
    summary,
    findingOrder,
    uncertainties: cleanStrArray(raw?.uncertainties, 4, 200),
  };
}

const TRACE_SYSTEM = `You are the explaining layer of sakshi's tracing (personal on-chain investigator).
You receive a reconstructed transaction flow: who gained/lost SOL and tokens (balance changes), the top extractor and source, token movers by owner, and forward hops (the extractor's next value-sending transactions).
Rules:
- Write a title (max 110 chars) and a narrative (max 3500 chars): a clear timeline in plain English of what the money did, using ONLY figures/addresses in the input.
- Never assert intent: hack, insider theft, and legitimate withdrawal can look identical in flow data. Say what moved, from where, to where, when — and what remains unresolved.
- Never name or accuse a person. Describe wallets and transactions.
- keyQuestions: max 4 concrete follow-up checks a human investigator would run next, based on gaps in the input.
Respond with ONLY a JSON object: {"title": string, "narrative": string, "keyQuestions": string[]}.`;

const IDENTIFY_SYSTEM = `You resolve actor identities for TRACE case files.
You receive wallet clusters (ref, kind, wallet addresses, on-chain stats) and web evidence excerpts (title, url, tier, excerpt).
Rules:
- Assign a displayName ONLY if a provided web source explicitly links that cluster's wallet/funder address (or the cluster itself) to a name/handle/organization. Quote the connection in the note field.
- sourceUrls must be a subset of the provided webEvidence urls, and must support the name.
- confidence: high = primary-tier source explicitly links address to name; medium = major reporting; low = social/unvetted mentions only.
- If no source supports a name, return displayName=null for that cluster. Never invent a name, never infer identity from behavior alone.
- Names are reported aliases/handles as published; do not add accusations beyond what the source states.
Respond with ONLY a JSON object: {"actors": [{"ref": string, "displayName": string|null, "confidence": "high"|"medium"|"low", "sourceUrls": string[], "note": string}]}.`;

export interface ActorAssignment {
  displayName: string;
  confidence: 'high' | 'medium' | 'low';
  sourceUrls: string[];
  note: string | null;
}

export async function identifyActorsAi(input: {
  clusters: { ref: string; kind: string; wallets: string[]; statsLabel: string }[];
  webEvidence: { url: string; title: string | null; tier: string; excerpt: string }[];
}): Promise<Map<string, ActorAssignment>> {
  const raw = await chatJson<any>(IDENTIFY_SYSTEM, input);
  const out = new Map<string, ActorAssignment>();
  const validRefs = new Set(input.clusters.map((c) => c.ref));
  const validUrls = new Set(input.webEvidence.map((e) => e.url));
  const list = Array.isArray(raw?.actors) ? raw.actors : [];
  for (const a of list) {
    if (!validRefs.has(a?.ref)) continue;
    const displayName = cleanStr(a.displayName, 80);
    const sourceUrls = cleanStrArray(a.sourceUrls, 5, 500).filter((u) => validUrls.has(u));
    if (!displayName || !sourceUrls.length) continue;
    const confidence = ['high', 'medium', 'low'].includes(a.confidence) ? a.confidence : 'low';
    out.set(a.ref, {
      displayName,
      confidence: confidence as ActorAssignment['confidence'],
      sourceUrls,
      note: cleanStr(a.note, 300) || null,
    });
  }
  return out;
}

const EXPLAIN_SYSTEM = `You explain wallets to a reader who does NOT know crypto. For each entity you receive ONLY verified facts (address, role in this case, % of supply, profit, buy/sell totals, first-buy time, first funder + time, and web mentions with urls).
Rules:
- explanation: 1-3 plain sentences a beginner understands. Say what this wallet did, when, and why it matters in this case. Translate jargon ("holds 49% of all coins", "made $8.6M profit").
- Refer to wallets by role or name only ("the largest holder", "this trader", "the shared funder"). NEVER paste wallet addresses (full or shortened) into sentences.
- Round percentages to 1 decimal place and money to whole dollars.
- Use ONLY the facts given. Never invent dates, amounts, people, or links that are not in the input. If a fact is missing, say "we don't know ... yet" in plain words.
- identityName: ONLY if a web mention for THIS entity explicitly links its address to a name/handle. Then also return those mention urls in sourceUrls. Otherwise identityName=null.
- Never accuse a person; describe wallets and transactions.
Output ONLY JSON: {"explanations":[{"wallet":string,"identityName":string|null,"explanation":string,"sourceUrls":string[]}]}`;

export interface EntityExplanation {
  identityName: string | null;
  explanation: string;
  sourceUrls: string[];
}

export async function explainEntitiesAi(input: {
  entities: { wallet: string; kind: string; facts: Record<string, unknown>; mentions: { url: string; title: string | null; tier: string; excerpt: string }[] }[];
}): Promise<Map<string, EntityExplanation>> {
  const raw = await chatJson<any>(EXPLAIN_SYSTEM, input);
  const out = new Map<string, EntityExplanation>();
  const validWallets = new Set(input.entities.map((e) => e.wallet));
  const validUrls = new Set(input.entities.flatMap((e) => e.mentions.map((m) => m.url)));
  const list = Array.isArray(raw?.explanations) ? raw.explanations : [];
  for (const a of list) {
    if (!validWallets.has(a?.wallet)) continue;
    const explanation = cleanStr(a.explanation, 500);
    if (!explanation) continue;
    const sourceUrls = cleanStrArray(a.sourceUrls, 5, 500).filter((u) => validUrls.has(u));
    const identityName = sourceUrls.length ? cleanStr(a.identityName, 80) || null : null;
    out.set(a.wallet, { identityName, explanation, sourceUrls });
  }
  return out;
}

const EXPLAIN_CASE_SYSTEM = `You write the plain-English explanations for a TRACE investigation case, for a reader who does NOT know crypto.
You receive a verified digest of the case: verdict facts, findings, top holders, top traders, clusters/actors, trades, exit samples, web evidence titles, and data gaps.
Write these sections (omit a section if its digest data is empty by returning null):
- verdict: 2-4 sentences telling the whole story: what happened, in what order, why it matters. Like an investigator's thread opener.
- findings: one entry per finding code present. Each: what was observed (translation of the finding), what it suggests, and what a human should check next. Include caveats from dataGaps where relevant.
- holders: who controls the supply and why that matters (2-3 sentences). Name wallets by their actor explanation if provided.
- traders: who made/lost money and what their trading pattern suggests.
- graph: how the wallets connect (funders, clusters) in plain words.
- exit: what a holder could still get out and why the impact haircut matters (only if exitSamples present).
- trades: what the trading activity looks like (volume concentration, timing) in plain words.
Rules: ONLY numbers/facts in the digest. Never invent people, dates, amounts, or identities. Identity names only as attributed reporting from webEvidence. Never accuse a person; describe wallets and transactions. Each section max 600 chars, verdict max 900.
Respond ONLY JSON: {"verdict":string|null,"findings":[{"code":string,"explanation":string}],"holders":string|null,"traders":string|null,"graph":string|null,"exit":string|null,"trades":string|null}`;

export interface CaseExplanations {
  verdict: string | null;
  findings: { code: string; explanation: string }[];
  holders: string | null;
  traders: string | null;
  graph: string | null;
  exit: string | null;
  trades: string | null;
}

export async function explainCaseAi(digest: unknown): Promise<CaseExplanations> {
  const raw = await chatJson<any>(EXPLAIN_CASE_SYSTEM, digest);
  const findingsRaw = Array.isArray(raw?.findings) ? raw.findings : [];
  return {
    verdict: cleanStr(raw?.verdict, 900) || null,
    findings: findingsRaw
      .filter((f: any) => typeof f?.code === 'string' && cleanStr(f.explanation, 600))
      .map((f: any) => ({ code: cleanStr(f.code, 40), explanation: cleanStr(f.explanation, 600) }))
      .slice(0, 12),
    holders: cleanStr(raw?.holders, 600) || null,
    traders: cleanStr(raw?.traders, 600) || null,
    graph: cleanStr(raw?.graph, 600) || null,
    exit: cleanStr(raw?.exit, 600) || null,
    trades: cleanStr(raw?.trades, 600) || null,
  };
}

export async function narrateTrace(report: unknown): Promise<TraceNarrativeAi> {
  const raw = await chatJson<any>(TRACE_SYSTEM, report);
  const title = cleanStr(raw?.title, 110);
  const narrative = cleanStr(raw?.narrative, 3500);
  if (!title || !narrative) throw new Error('AI trace narrative failed validation (empty title/narrative)');
  return { title, narrative, keyQuestions: cleanStrArray(raw?.keyQuestions, 4, 250) };
}
