import type { PreparedChat } from './types.js';
export type { PreparedChat } from './types.js';

import { asc, eq } from 'drizzle-orm';
import { db } from '../../core/db/client.js';
import {
  actorIdentities,
  cases as casesTable,
  findings as findingsTable,
  tokens as tokensTable,
  walletActivity,
  webEvidence as webEvidenceTable,
} from '../../core/db/schema.js';
import { config, hasAiKey } from '../../core/config.js';
import { chatJson } from '../agent/ai.js';
import { getCaseDetail } from '../cases/service.js';
import { num } from '../providers/coingecko.js';
import {
  NAVIGATE_PREFIXES,
  TAB_WHITELIST,
  WIDGET_TYPES,
  type ActorSource,
  type ActorWidgetData,
  type ChatAction,
  type ChatMessage,
  type ChatRequestInput,
  type ChatResponse,
  type ChatTab,
  type ChatWidget,
  type ExitWidgetData,
  type FindingItem,
  type HolderItem,
  type PriceChangesWidgetData,
  type ChatStreamEmit,
  type ChatStreamEvent,
  type ReasoningEntry,
  type TokenChartCandle,
  type WidgetType,
} from './types.js';

const MAX_HISTORY = 10;
const MAX_CONTENT_CHARS = 2000;
const MAX_REPLY_CHARS = 1200;
const MAX_WIDGETS = 3;
const MAX_ACTIONS = 2;

export class ChatHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function badRequest(message: string): ChatHttpError {
  return new ChatHttpError(400, message);
}

// ---------- request parsing ----------

export function parseChatRequest(body: unknown): Required<Pick<ChatRequestInput, 'messages'>> & {
  caseId: string | null;
  messages: ChatMessage[];
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('request body must be an object { caseId?, messages[] }');
  }
  const raw = body as Record<string, unknown>;

  let caseId: string | null = null;
  if (raw.caseId !== undefined && raw.caseId !== null) {
    if (typeof raw.caseId !== 'string') throw badRequest('caseId must be a string or null');
    const trimmed = raw.caseId.trim();
    caseId = trimmed.length ? trimmed : null;
  }

  if (!Array.isArray(raw.messages) || raw.messages.length === 0) {
    throw badRequest('messages must be a non-empty array');
  }
  const messages: ChatMessage[] = raw.messages.map((m, i) => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) {
      throw badRequest(`messages[${i}] must be an object { role, content }`);
    }
    const rec = m as Record<string, unknown>;
    if (rec.role !== 'user' && rec.role !== 'assistant') {
      throw badRequest(`messages[${i}].role must be 'user' or 'assistant'`);
    }
    if (typeof rec.content !== 'string') {
      throw badRequest(`messages[${i}].content must be a string`);
    }
    return { role: rec.role, content: rec.content.slice(0, MAX_CONTENT_CHARS) };
  });

  const capped = messages.slice(-MAX_HISTORY);
  const last = capped[capped.length - 1];
  if (!last || last.role !== 'user') {
    throw badRequest('last message must be a user message');
  }
  if (!last.content.trim().length) {
    throw badRequest('last message content must be non-empty');
  }
  return { caseId, messages: capped };
}

// ---------- pure validators (exported for tests) ----------

export function isWidgetType(v: unknown): v is WidgetType {
  return typeof v === 'string' && (WIDGET_TYPES as readonly string[]).includes(v);
}

export function isChatTab(v: unknown): v is ChatTab {
  return typeof v === 'string' && (TAB_WHITELIST as readonly string[]).includes(v);
}

export function isValidNavigatePath(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const p = v.trim();
  if (!p.startsWith('/')) return false;
  if (p.startsWith('//')) return false;
  if (p.includes('://') || p.includes('\\') || /\s/.test(p)) return false;
  return NAVIGATE_PREFIXES.some((prefix) => p.startsWith(prefix));
}

export function validateChatAction(a: unknown): a is ChatAction {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false;
  const rec = a as Record<string, unknown>;
  if (rec.type === 'openCase') {
    if (typeof rec.caseId !== 'string' || !rec.caseId.trim()) return false;
    if (rec.tab !== undefined && !isChatTab(rec.tab)) return false;
    return true;
  }
  if (rec.type === 'switchTab') return isChatTab(rec.tab);
  if (rec.type === 'navigate') return isValidNavigatePath(rec.path);
  return false;
}

export function validateChatResponseErrors(resp: unknown): string[] {
  if (!resp || typeof resp !== 'object' || Array.isArray(resp)) return ['response must be an object'];
  const r = resp as Record<string, unknown>;
  const errors: string[] = [];
  if (typeof r.reply !== 'string' || !r.reply.trim()) errors.push('reply must be a non-empty string');
  // Streamed assembly is {reply, widgets, actions}; reasoning is collected
  // from SSE events alongside it, so it is validated only when present.
  if (r.reasoning !== undefined && !Array.isArray(r.reasoning)) {
    errors.push('reasoning must be an array when present');
  } else if (Array.isArray(r.reasoning)) {
    for (const e of r.reasoning as unknown[]) {
      if (
        !e ||
        typeof e !== 'object' ||
        typeof (e as any).tool !== 'string' ||
        !(e as any).tool.trim() ||
        typeof (e as any).summary !== 'string' ||
        !(e as any).summary.trim()
      ) {
        errors.push('reasoning entries must be {tool, summary} non-empty strings');
        break;
      }
    }
  }
  if (!Array.isArray(r.widgets)) {
    errors.push('widgets must be an array');
  } else {
    if (r.widgets.length > MAX_WIDGETS) errors.push(`widgets must be at most ${MAX_WIDGETS}`);
    for (const w of r.widgets as unknown[]) {
      if (!w || typeof w !== 'object' || Array.isArray(w)) {
        errors.push('each widget must be an object');
        break;
      }
      const wr = w as Record<string, unknown>;
      if (!isWidgetType(wr.type)) {
        errors.push(`widget type must be one of ${WIDGET_TYPES.join(', ')}`);
        break;
      }
      if (!wr.data || typeof wr.data !== 'object' || Array.isArray(wr.data)) {
        errors.push('each widget must carry a data object');
        break;
      }
    }
  }
  if (!Array.isArray(r.actions)) {
    errors.push('actions must be an array');
  } else {
    if (r.actions.length > MAX_ACTIONS) errors.push(`actions must be at most ${MAX_ACTIONS}`);
    else if (!(r.actions as unknown[]).every((a) => validateChatAction(a))) {
      errors.push('actions must match the openCase/switchTab/navigate contract and whitelists');
    }
  }
  return errors;
}

export function validateChatResponse(resp: unknown): boolean {
  return validateChatResponseErrors(resp).length === 0;
}

// ---------- digest context (DB-grounded) ----------

interface ActorCtx {
  wallet: string;
  displayName: string | null; // reported-only name (null for descriptive rows)
  labelKind: string;
  confidence: string;
  explanation: string | null;
  sources: ActorSource[];
}

interface ChatContext {
  caseId: string | null;
  caseRow: any | null;
  tokenRow: any | null;
  symbol: string | null;
  findings: FindingItem[];
  actors: ActorCtx[];
  webEvidence: { title: string | null; url: string; tier: string }[];
  holdersItems: HolderItem[];
  traders: { wallet: string; realizedPnlUsd: number | null; totalBuyUsd: number | null; totalSellUsd: number | null }[];
  detail: any | null;
  candles: TokenChartCandle[];
  priceUsd: number | null;
  priceChanges: PriceChangesWidgetData | null;
  exitData: ExitWidgetData | null;
}

function normalizeSources(raw: unknown): ActorSource[] {
  if (!Array.isArray(raw)) return [];
  const out: ActorSource[] = [];
  for (const s of raw) {
    if (typeof s === 'string') {
      if (s.trim()) out.push({ title: null, url: s, tier: 'web' });
    } else if (s && typeof s === 'object') {
      const rec = s as Record<string, unknown>;
      const url = typeof rec.url === 'string' ? rec.url : '';
      if (!url) continue;
      out.push({
        title: typeof rec.title === 'string' ? rec.title : null,
        url,
        tier: typeof rec.tier === 'string' && rec.tier ? rec.tier : 'web',
      });
    }
  }
  return out;
}

function isLpLabel(label: unknown): boolean {
  return typeof label === 'string' && /^LP$/i.test(label.trim());
}

function shortAddr(a: string): string {
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

async function buildContext(caseId: string | null): Promise<ChatContext> {
  const empty: ChatContext = {
    caseId,
    caseRow: null,
    tokenRow: null,
    symbol: null,
    findings: [],
    actors: [],
    webEvidence: [],
    holdersItems: [],
    traders: [],
    detail: null,
    candles: [],
    priceUsd: null,
    priceChanges: null,
    exitData: null,
  };
  if (!caseId) return empty;

  const [caseRow] = await db.select().from(casesTable).where(eq(casesTable.id, caseId));
  if (!caseRow) throw new ChatHttpError(404, 'case not found');

  const findingRows = await db
    .select()
    .from(findingsTable)
    .where(eq(findingsTable.caseId, caseId))
    .orderBy(asc(findingsTable.createdAt));
  const findings: FindingItem[] = findingRows.map((f) => ({
    code: f.code,
    kind: f.kind,
    severity: f.severity,
    confidence: f.confidence,
    message: f.message,
  }));

  const actorRows = await db
    .select()
    .from(actorIdentities)
    .where(eq(actorIdentities.caseId, caseId))
    .orderBy(asc(actorIdentities.createdAt));
  const actors: ActorCtx[] = actorRows.map((a) => ({
    wallet: a.wallet,
    // Descriptive rows store a sentence template in displayName; only a
    // reported label is a name (same rule getCaseDetail applies).
    displayName: a.labelKind === 'reported' && a.displayName ? a.displayName : null,
    labelKind: a.labelKind,
    confidence: a.confidence,
    explanation: a.explanation ?? a.note ?? null,
    sources: normalizeSources(a.sources as unknown),
  }));
  const actorByWallet = new Map(actors.map((a) => [a.wallet, a]));

  const webRows = await db
    .select({ title: webEvidenceTable.title, url: webEvidenceTable.url, tier: webEvidenceTable.tier })
    .from(webEvidenceTable)
    .where(eq(webEvidenceTable.caseId, caseId))
    .limit(6);
  const webEvidence = webRows.map((w) => ({ title: w.title ?? null, url: w.url, tier: w.tier }));

  const ctx: ChatContext = { ...empty, caseRow, findings, actors, webEvidence };
  if (caseRow.subjectType !== 'token') return ctx;

  const mint: string = caseRow.tokenMint ?? caseRow.subjectId;
  const [tokenRow] = await db.select().from(tokensTable).where(eq(tokensTable.mint, mint));
  ctx.tokenRow = tokenRow ?? null;

  // Same source getCaseDetail uses for timeline/exit/graph (stored payload
  // candles/exit first, live CoinGecko only when nothing is stored).
  const detail: any = await getCaseDetail(caseId).catch(() => null);
  ctx.detail = detail;
  if (!ctx.tokenRow && detail?.token) ctx.tokenRow = detail.token;
  ctx.symbol = ctx.tokenRow?.symbol ?? detail?.token?.symbol ?? null;

  const acts = await db.select().from(walletActivity).where(eq(walletActivity.tokenMint, mint));

  // Pool addresses to exclude from holders: the token's pool plus any pool
  // in the stored CoinGecko raw (mirrors the agent's holder filter).
  const poolAddrs = new Set<string>();
  if (ctx.tokenRow?.poolAddress) poolAddrs.add(ctx.tokenRow.poolAddress);
  if (detail?.token?.poolAddress) poolAddrs.add(detail.token.poolAddress);
  const included = (ctx.tokenRow?.raw as any)?.included;
  if (Array.isArray(included)) {
    for (const inc of included) {
      const addr = inc?.type === 'pool' ? inc?.attributes?.address : undefined;
      if (typeof addr === 'string' && addr) poolAddrs.add(addr);
    }
  }

  // Holders: prefer getCaseDetail's processed list, else wallet_activity.
  const holderItems: HolderItem[] = [];
  const detailHolders: any[] = Array.isArray(detail?.holders) ? detail.holders : [];
  const filteredDetail = detailHolders.filter(
    (h) => h?.wallet && !poolAddrs.has(h.wallet) && !isLpLabel(h.label),
  );
  if (filteredDetail.length) {
    const sorted = [...filteredDetail].sort((a, b) => (num(b.pctSupply) ?? 0) - (num(a.pctSupply) ?? 0));
    for (const h of sorted.slice(0, 5)) {
      const actor = actorByWallet.get(h.wallet);
      holderItems.push({
        wallet: h.wallet,
        pctSupply: num(h.pctSupply),
        valueUsd: num(h.valueUsd),
        displayName: actor ? actor.displayName : (h.displayName ?? null),
        explanation: h.explanation ?? actor?.explanation ?? null,
      });
    }
  } else {
    const rows = acts
      .filter(
        (a) =>
          a.role === 'top_holder' &&
          !poolAddrs.has(a.wallet) &&
          !isLpLabel((a.raw as any)?.label) &&
          !isLpLabel((a.raw as any)?.Label),
      )
      .sort((a, b) => Number(b.pctSupply ?? 0) - Number(a.pctSupply ?? 0))
      .slice(0, 5);
    for (const r of rows) {
      const actor = actorByWallet.get(r.wallet);
      holderItems.push({
        wallet: r.wallet,
        pctSupply: num(r.pctSupply),
        valueUsd: num((r.raw as any)?.value),
        displayName: actor?.displayName ?? null,
        explanation: actor?.explanation ?? null,
      });
    }
  }
  ctx.holdersItems = holderItems;

  // Traders (digest only): getCaseDetail list, else wallet_activity.
  const detailTraders: any[] = Array.isArray(detail?.traders) ? detail.traders : [];
  if (detailTraders.length) {
    ctx.traders = detailTraders.slice(0, 5).map((t) => ({
      wallet: t.wallet,
      realizedPnlUsd: num(t.realizedPnlUsd),
      totalBuyUsd: num(t.totalBuyUsd),
      totalSellUsd: num(t.totalSellUsd),
    }));
  } else {
    ctx.traders = acts
      .filter((a) => a.role === 'top_trader')
      .sort((a, b) => Number(b.realizedPnlUsd ?? 0) - Number(a.realizedPnlUsd ?? 0))
      .slice(0, 5)
      .map((a) => ({
        wallet: a.wallet,
        realizedPnlUsd: num(a.realizedPnlUsd),
        totalBuyUsd: num(a.totalBuyUsd),
        totalSellUsd: num(a.totalSellUsd),
      }));
  }

  // Candles: detail.timeline (stored payload else getOhlcv minute), latest 120.
  const timeline: any[] = Array.isArray(detail?.timeline) ? detail.timeline : [];
  const candles: TokenChartCandle[] = [];
  for (const c of timeline) {
    const t = num(c?.timestamp ?? c?.t);
    const o = num(c?.open ?? c?.o);
    const h = num(c?.high ?? c?.h);
    const l = num(c?.low ?? c?.l);
    const close = num(c?.close ?? c?.c);
    const v = num(c?.volume ?? c?.v);
    if (t === null || o === null || h === null || l === null || close === null) continue;
    candles.push({ t, o, h, l, c: close, v: v ?? 0 });
  }
  candles.sort((a, b) => a.t - b.t);
  ctx.candles = candles.slice(-120);

  // Price: frozen stats snapshot, then stored token raw, then latest
  // snapshot, then last candle close. Never invented.
  const statsPrice = num((caseRow.payload as any)?.stats?.priceUsd);
  const rawPrice = num((ctx.tokenRow?.raw as any)?.data?.attributes?.price_usd);
  const snaps: any[] = Array.isArray(detail?.snapshots) ? detail.snapshots : [];
  const snapPrice = snaps.length ? num(snaps[snaps.length - 1]?.priceUsd) : null;
  const lastClose = ctx.candles.length ? ctx.candles[ctx.candles.length - 1].c : null;
  ctx.priceUsd = statsPrice ?? rawPrice ?? snapPrice ?? lastClose;

  // Price changes: pool attributes on the stored token raw, exactly as
  // CaseDetailPage reads them (raw.included pool price_change_percentage).
  const poolAttrs =
    included?.find?.((i: any) => i?.type === 'pool')?.attributes ?? {};
  const pc = poolAttrs?.price_change_percentage ?? {};
  ctx.priceChanges = {
    symbol: ctx.symbol,
    m5: num(pc.m5),
    h1: num(pc.h1),
    h6: num(pc.h6),
    h24: num(pc.h24),
  };

  // Exit exposure from getCaseDetail (stored payload exit, else live calc).
  const exitRaw: any = detail?.exit ?? null;
  if (exitRaw) {
    const exposure: any = exitRaw.exposure ?? exitRaw;
    if (exposure && typeof exposure === 'object' && ('modeled' in exposure || Array.isArray(exposure.samples))) {
      const samples = (Array.isArray(exposure.samples) ? exposure.samples : [])
        .map((s: any) => ({
          sizeUsd: num(s?.sizeUsd),
          outUsd: num(s?.outUsd),
          priceImpactPct: num(s?.priceImpactPct),
        }))
        .filter((s: any) => s.sizeUsd !== null)
        .map((s: any) => ({ sizeUsd: s.sizeUsd as number, outUsd: s.outUsd, priceImpactPct: s.priceImpactPct }));
      const latestReserve = snaps.length ? num(snaps[snaps.length - 1]?.reserveUsd) : null;
      ctx.exitData = {
        symbol: ctx.symbol,
        modeled: Boolean(exposure.modeled),
        reason: typeof exposure.reason === 'string' ? exposure.reason : null,
        reserveUsd: num(exposure.reserveUsd) ?? latestReserve,
        peakReserveUsd: num(exitRaw.peakReserveUsd) ?? num(detail?.peakReserveUsd),
        samples,
      };
    }
  }
  return ctx;
}

function pickActor(ctx: ChatContext, messages: ChatMessage[]): ActorCtx | null {
  if (!ctx.actors.length) return null;
  const last = messages[messages.length - 1]?.content ?? '';
  const mentions = (text: string, a: ActorCtx) =>
    text.includes(a.wallet) || (a.displayName !== null && text.includes(a.displayName));
  const byLast = ctx.actors.find((a) => mentions(last, a));
  if (byLast) return byLast;
  const whole = messages.map((m) => m.content).join('\n');
  const byHistory = ctx.actors.find((a) => mentions(whole, a));
  if (byHistory) return byHistory;
  return ctx.actors.find((a) => a.labelKind === 'reported') ?? ctx.actors[0];
}

// ---------- widget builders (server-filled, null = omit) ----------

function buildWidget(type: WidgetType, ctx: ChatContext, messages: ChatMessage[]): ChatWidget | null {
  const row = ctx.caseRow;
  switch (type) {
    case 'case': {
      if (!row) return null;
      return {
        type: 'case',
        data: {
          caseId: row.id,
          symbol: ctx.symbol,
          subjectType: row.subjectType,
          kind: row.kind,
          status: row.status,
          score: row.score,
          severityLabel: row.severityLabel ?? null,
          headline: row.headline ?? null,
          summary: row.summary ?? null,
        },
      };
    }
    case 'token-chart': {
      if (!row || row.subjectType !== 'token' || !ctx.candles.length) return null;
      return {
        type: 'token-chart',
        data: { symbol: ctx.symbol, priceUsd: ctx.priceUsd, candles: ctx.candles },
      };
    }
    case 'price-changes': {
      if (!row || row.subjectType !== 'token' || !ctx.priceChanges) return null;
      const d = ctx.priceChanges;
      if (d.m5 === null && d.h1 === null && d.h6 === null && d.h24 === null) return null;
      return { type: 'price-changes', data: d };
    }
    case 'actor': {
      const actor = pickActor(ctx, messages);
      if (!actor) return null;
      const data: ActorWidgetData = {
        wallet: actor.wallet,
        displayName: actor.displayName,
        labelKind: actor.labelKind,
        confidence: actor.confidence,
        explanation: actor.explanation,
        sources: actor.sources,
      };
      return { type: 'actor', data };
    }
    case 'findings': {
      if (!row || !ctx.findings.length) return null;
      return { type: 'findings', data: { caseId: row.id, items: ctx.findings } };
    }
    case 'holders': {
      if (!row || row.subjectType !== 'token' || !ctx.holdersItems.length) return null;
      return { type: 'holders', data: { symbol: ctx.symbol, items: ctx.holdersItems } };
    }
    case 'exit': {
      if (!row || row.subjectType !== 'token' || !ctx.exitData) return null;
      return { type: 'exit', data: ctx.exitData };
    }
    default:
      return null;
  }
}

function buildWidgets(types: WidgetType[], ctx: ChatContext, messages: ChatMessage[]): ChatWidget[] {
  const out: ChatWidget[] = [];
  const seen = new Set<string>();
  for (const t of types) {
    if (out.length >= MAX_WIDGETS) break;
    if (seen.has(t)) continue;
    seen.add(t);
    const w = buildWidget(t, ctx, messages);
    if (w) out.push(w);
  }
  return out;
}

// ---------- digest for the model ----------

function buildDigest(ctx: ChatContext, messages: ChatMessage[]): Record<string, unknown> {
  const row = ctx.caseRow;
  const last = messages[messages.length - 1];
  let payloadSummary: unknown = null;
  if (row && row.subjectType === 'transaction') {
    const p: any = row.payload ?? {};
    payloadSummary = {
      totalSolExtracted: p.summary?.totalSolExtracted ?? null,
      topExtractor: p.summary?.topExtractor ?? null,
      topSource: p.summary?.topSource ?? null,
      forwardHops: (p.forwardHops ?? []).length,
      tokenMintsMoved: p.summary?.tokenMintsMoved ?? [],
    };
  } else if (row && row.subjectType === 'wallet') {
    const p: any = row.payload ?? {};
    payloadSummary = {
      solBalance: p.solBalance ?? null,
      firstFunder: p.funding?.fundedBy ?? null,
      topTokens: (p.topTokenBalances ?? []).slice(0, 5),
    };
  }
  const graph: any = ctx.detail?.graph ?? null;
  const dataGaps: string[] = [];
  if (row?.subjectType === 'token') {
    if (!ctx.candles.length) dataGaps.push('price candles unavailable');
    if (!ctx.holdersItems.length) dataGaps.push('top holders unavailable');
    if (!ctx.traders.length) dataGaps.push('top traders unavailable');
    if (!ctx.exitData) dataGaps.push('exit exposure unavailable');
  }
  return {
    question: last?.content ?? '',
    history: messages,
    case: row
      ? {
          caseId: row.id,
          subjectType: row.subjectType,
          kind: row.kind,
          status: row.status,
          score: row.score,
          severityLabel: row.severityLabel ?? null,
          headline: row.headline ?? null,
          summary: row.summary ?? null,
          symbol: ctx.symbol,
        }
      : null,
    product: row
      ? undefined
      : 'sakshi investigates Solana tokens, wallets, and transactions for rug and theft patterns (holders, traders, funding links, exit liquidity).',
    findings: ctx.findings.slice(0, 15),
    actors: ctx.actors.slice(0, 12).map((a) => ({
      wallet: a.wallet,
      displayName: a.displayName,
      labelKind: a.labelKind,
      confidence: a.confidence,
      explanation: a.explanation,
    })),
    token:
      row?.subjectType === 'token' && ctx.tokenRow
        ? {
            symbol: ctx.tokenRow.symbol ?? null,
            name: ctx.tokenRow.name ?? null,
            poolAddress: ctx.tokenRow.poolAddress ?? null,
            poolCreatedAt: ctx.tokenRow.poolCreatedAt ?? null,
            priceUsd: ctx.priceUsd,
          }
        : null,
    topHolders: ctx.holdersItems,
    topTraders: ctx.traders,
    priceChanges: ctx.priceChanges,
    chart: ctx.candles.length
      ? {
          candles: ctx.candles.length,
          firstClose: ctx.candles[0].c,
          latestClose: ctx.candles[ctx.candles.length - 1].c,
          latestAt: ctx.candles[ctx.candles.length - 1].t,
        }
      : null,
    exit: ctx.exitData,
    graph: graph
      ? {
          nodes: Array.isArray(graph.nodes) ? graph.nodes.length : 0,
          edges: Array.isArray(graph.edges) ? graph.edges.length : 0,
          clusters: Array.isArray(graph.clusters) ? graph.clusters : [],
        }
      : null,
    tradeStats: ctx.detail?.tradeStats ?? null,
    webEvidence: ctx.webEvidence,
    payloadSummary,
    dataGaps,
  };
}

// ---------- deterministic fallback ----------

const NO_CASE_REPLY =
  'Sakshi investigates Solana tokens, wallets, and transactions for rug and theft patterns. Open a case for a token mint, wallet address, or transaction signature, and sakshi traces holders, traders, funding links, and exit liquidity to flag risky patterns. Open a case from the Cases page, then ask about it here.';

function buildFallbackReply(ctx: ChatContext): string {
  const row = ctx.caseRow;
  if (!row) return NO_CASE_REPLY;
  const headline = typeof row.headline === 'string' && row.headline.trim() ? row.headline.trim() : null;
  const title =
    headline ??
    (ctx.symbol
      ? `${ctx.symbol} ${row.kind} case`
      : `${String(row.kind)} case`);
  const statusLabel = String(row.status).replaceAll('_', ' ');
  const scorePart =
    row.subjectType === 'token'
      ? `risk score ${row.score}/100`
      : typeof row.severityLabel === 'string' && row.severityLabel.trim()
        ? row.severityLabel.trim()
        : null;
  const severityRank: Record<string, number> = { critical: 0, warning: 1, info: 2 };
  const topFinding =
    [...ctx.findings].sort(
      (a, b) => (severityRank[a.severity] ?? 3) - (severityRank[b.severity] ?? 3),
    )[0] ?? null;
  const findingSentence = topFinding
    ? `Top finding (${topFinding.code}): ${topFinding.message}`
    : row.status === 'closed_no_pattern'
      ? 'No pattern reached the investigation thresholds in this case.'
      : 'No findings are recorded for this case yet.';
  const summary = typeof row.summary === 'string' ? row.summary.trim() : '';
  const parts = [
    `${title}. Status: ${statusLabel}${scorePart ? ` · ${scorePart}` : ''}.`,
    findingSentence,
  ];
  if (summary && summary !== title) parts.push(summary);
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_REPLY_CHARS);
}

function defaultWidgetTypes(ctx: ChatContext, messages: ChatMessage[]): WidgetType[] {
  const q = (messages[messages.length - 1]?.content ?? '').toLowerCase();
  const wanted: WidgetType[] = [];
  if (ctx.caseRow) wanted.push('case');
  if (/exit|sell|get out|how much.*out|liquidity|drain/.test(q)) wanted.push('exit');
  if (/holder|supply|concentrat|whale|who owns|holds/.test(q)) wanted.push('holders');
  if (/actor|who is|person|identity|behind|funder|cluster/.test(q)) wanted.push('actor');
  if (/chart|candle|ohlc/.test(q)) wanted.push('token-chart');
  if (/price change|how much.*(move|change|drop|rise)|24h|this hour|percent|%/.test(q)) {
    wanted.push('price-changes');
  }
  if (ctx.findings.length) wanted.push('findings');
  return wanted;
}

// ---------- model path ----------

const CHAT_SYSTEM = `You are the chat assistant inside sakshi, a Solana on-chain investigation tool.
You receive ONLY the digest JSON (plus conversation history and the current question). Answer ONLY from the digest, in plain English text (NOT JSON), concise, max about 1200 characters.
Rules:
- Never invent numbers, names, wallets, dates, or findings that are not in the digest.
- Identity names only when labelKind is "reported" in the digest, as attributed reporting; never present a reported identity as established fact. Never name or accuse a person; describe wallets and transactions.
- Refer to wallets by role or reported name. Do not paste full wallet addresses into sentences.
- Round money to whole dollars and percentages to 1 decimal place when you restate figures.
- If a needed fact is in dataGaps or absent, say it is not available rather than guessing.`;

const SELECT_SYSTEM = `You select follow-up widgets and actions for a chat answer that was already shown to the user in sakshi, a Solana investigation tool.
You receive the user's question, the streamed reply, availableWidgetTypes, the actionCatalogue, tab whitelist, and navigate path prefixes.
Rules:
- widgetTypes: choose at most 3, only from availableWidgetTypes, in the order the UI should show them. Only pick types the reply actually puts in context.
- actions: choose at most 2, only from the actionCatalogue. openCase only with the exact caseId given. Tabs only from the tab whitelist. Navigate paths only under the given prefixes.
Respond with ONLY a JSON object: {"widgetTypes": string[], "actions": []}.`;

function sanitizeActions(rawActions: unknown, ctx: ChatContext): ChatAction[] {
  if (!Array.isArray(rawActions)) return [];
  const out: ChatAction[] = [];
  for (const a of rawActions) {
    if (out.length >= MAX_ACTIONS) break;
    if (!a || typeof a !== 'object' || Array.isArray(a)) continue;
    const rec = a as Record<string, unknown>;
    if (rec.type === 'openCase') {
      // Grounding: only ever navigate to the case already in the digest.
      if (typeof rec.caseId !== 'string' || !ctx.caseId || rec.caseId !== ctx.caseId) continue;
      out.push(
        isChatTab(rec.tab)
          ? { type: 'openCase', caseId: ctx.caseId, tab: rec.tab }
          : { type: 'openCase', caseId: ctx.caseId },
      );
    } else if (rec.type === 'switchTab') {
      if (isChatTab(rec.tab)) out.push({ type: 'switchTab', tab: rec.tab });
    } else if (rec.type === 'navigate') {
      if (isValidNavigatePath(rec.path)) out.push({ type: 'navigate', path: String(rec.path).trim() });
    }
  }
  return out;
}

function sanitizeWidgetTypes(
  rawTypes: unknown,
  ctx: ChatContext,
  messages: ChatMessage[],
  available?: readonly WidgetType[],
): ChatWidget[] {
  if (!Array.isArray(rawTypes)) return [];
  const allowed = available ? new Set<string>(available) : null;
  const types: WidgetType[] = [];
  for (const t of rawTypes) {
    if (isWidgetType(t) && (!allowed || allowed.has(t))) types.push(t);
  }
  return buildWidgets(types, ctx, messages);
}

function availableWidgetTypes(ctx: ChatContext): WidgetType[] {
  if (!ctx.caseRow) return [];
  if (ctx.caseRow.subjectType === 'token') return [...WIDGET_TYPES];
  return ['case', 'findings', 'actor'];
}

function actionCatalogue(ctx: ChatContext): Record<string, unknown>[] {
  const catalogue: Record<string, unknown>[] = [];
  if (ctx.caseId) {
    catalogue.push({ type: 'openCase', caseId: ctx.caseId, tab: [...TAB_WHITELIST] });
  }
  catalogue.push({ type: 'switchTab', tab: [...TAB_WHITELIST] });
  catalogue.push({ type: 'navigate', pathPrefixes: [...NAVIGATE_PREFIXES] });
  return catalogue;
}

// ---------- streaming model call (phase 1) ----------
// Implemented here (not in agent/ai.ts, whose only chat-module change is
// exporting chatJson) reusing the same conventions as postChatMessage:
// `${config.aiBaseUrl}/chat/completions`, bearer auth, temperature 0.2,
// reasoning_effort low. No retry loop: retrying after partial deltas would
// duplicate streamed text; a pre-first-token failure falls back instead.
// The whole stream has one generous 120s AbortController timeout.

const MODEL_STREAM_TIMEOUT_MS = 120_000;

function deltaContentOf(payload: any): string {
  const content = payload?.choices?.[0]?.delta?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p: any) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : ''))
      .join('');
  }
  return '';
}

async function* bodyTextSegments(res: any): AsyncGenerator<string> {
  const body: any = res?.body;
  if (body === null || body === undefined) {
    const text = await res.text();
    if (text) yield text;
    return;
  }
  if (typeof body === 'string') {
    if (body) yield body;
    return;
  }
  if (typeof body.getReader === 'function') {
    const reader: any = body.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) yield decoder.decode(value, { stream: true });
      }
      const tail = decoder.decode();
      if (tail) yield tail;
    } finally {
      try {
        await reader.cancel?.();
      } catch {}
      try {
        reader.releaseLock?.();
      } catch {}
    }
    return;
  }
  if (typeof body[Symbol.asyncIterator] === 'function') {
    const decoder = new TextDecoder();
    for await (const chunk of body as AsyncIterable<any>) {
      if (typeof chunk === 'string') yield chunk;
      else if (chunk) yield decoder.decode(chunk, { stream: true });
    }
    const tail = decoder.decode();
    if (tail) yield tail;
    return;
  }
  const text = await res.text();
  if (text) yield text;
}

async function streamModelReply(
  ctx: ChatContext,
  messages: ChatMessage[],
  onDelta: (text: string) => void | Promise<void>,
): Promise<string> {
  if (!hasAiKey()) {
    throw new Error('AI API key not set (AI_API_KEY or MODEL_API_KEY in repo-root .env)');
  }
  const url = `${config.aiBaseUrl}/chat/completions`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), MODEL_STREAM_TIMEOUT_MS);
  let full = '';
  try {
    const res: any = await fetch(url, {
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
        stream: true,
        messages: [
          { role: 'system', content: CHAT_SYSTEM },
          {
            role: 'user',
            content: JSON.stringify({
              digest: buildDigest(ctx, messages),
              history: messages,
              question: messages[messages.length - 1]?.content ?? '',
            }),
          },
        ],
      }),
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = await res.text();
      } catch {}
      throw new Error(`AI endpoint ${res.status}: ${String(detail).slice(0, 300)}`);
    }
    let buffer = '';
    let sawDone = false;
    const handleLine = async (line: string): Promise<void> => {
      const trimmed = line.replace(/\r$/, '');
      if (!trimmed.startsWith('data:')) return;
      const payload = trimmed.slice(5).trim();
      if (!payload) return;
      if (payload === '[DONE]') {
        sawDone = true;
        return;
      }
      let parsed: any;
      try {
        parsed = JSON.parse(payload);
      } catch {
        return;
      }
      const text = deltaContentOf(parsed);
      if (!text) return;
      const remaining = MAX_REPLY_CHARS - full.length;
      if (remaining <= 0) {
        sawDone = true;
        return;
      }
      const piece = text.slice(0, remaining);
      full += piece;
      await onDelta(piece);
      if (full.length >= MAX_REPLY_CHARS) sawDone = true;
    };
    for await (const segment of bodyTextSegments(res)) {
      if (sawDone) break;
      buffer += segment;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        await handleLine(line);
        if (sawDone) break;
      }
    }
    if (!sawDone && buffer.trim()) await handleLine(buffer);
    return full;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- streaming entry points ----------


/**
 * Pre-stream validation: parse the body (400) and confirm the case exists
 * (404). Runs BEFORE any SSE headers or events so the route can answer
 * plain JSON {error} for failures.
 */
export async function prepareChat(input: unknown): Promise<PreparedChat> {
  const { caseId, messages } = parseChatRequest(input);
  if (caseId) {
    const [row] = await db
      .select({ id: casesTable.id })
      .from(casesTable)
      .where(eq(casesTable.id, caseId));
    if (!row) throw new ChatHttpError(404, 'case not found');
  }
  return { caseId, messages };
}

async function safeEmit(emit: ChatStreamEmit, evt: ChatStreamEvent): Promise<void> {
  try {
    await emit(evt);
  } catch {}
}

async function emitFallback(
  ctx: ChatContext,
  messages: ChatMessage[],
  emit: ChatStreamEmit,
): Promise<void> {
  await safeEmit(emit, {
    event: 'reasoning',
    data: { tool: 'fallback', summary: 'AI unavailable — deterministic summary' },
  });
  const reply = buildFallbackReply(ctx);
  await safeEmit(emit, { event: 'delta', data: { text: reply } });
  const widgets = buildWidgets(defaultWidgetTypes(ctx, messages), ctx, messages);
  await safeEmit(emit, { event: 'widgets', data: { widgets } });
  await safeEmit(emit, { event: 'actions', data: { actions: [] } });
  await safeEmit(emit, { event: 'done', data: { reply } });
}

export async function runChatStream(prepared: PreparedChat, emit: ChatStreamEmit): Promise<void> {
  const { caseId, messages } = prepared;
  let ctx: ChatContext;
  try {
    ctx = await buildContext(caseId);
  } catch (e) {
    await safeEmit(emit, {
      event: 'error',
      data: { error: e instanceof Error ? e.message : String(e) },
    });
    return;
  }

  if (ctx.caseRow) {
    const label =
      ctx.symbol ??
      (typeof ctx.caseRow.subjectId === 'string' ? shortAddr(ctx.caseRow.subjectId) : 'case');
    await safeEmit(emit, {
      event: 'reasoning',
      data: {
        tool: 'getCaseDigest',
        summary: `Loaded ${label} · ${ctx.findings.length} findings · ${ctx.actors.length} actors`,
      },
    });
  }

  if (!hasAiKey()) {
    await emitFallback(ctx, messages, emit);
    return;
  }

  await safeEmit(emit, {
    event: 'reasoning',
    data: { tool: 'model', summary: `${config.aiModel} is drafting` },
  });

  let fullText = '';
  let emittedDeltas = 0;
  try {
    fullText = await streamModelReply(ctx, messages, async (text) => {
      emittedDeltas += 1;
      await safeEmit(emit, { event: 'delta', data: { text } });
    });
    if (!fullText.trim()) throw new Error('model produced no text');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (emittedDeltas === 0) {
      console.warn('[chat] model failed before first token, deterministic fallback:', msg);
      await emitFallback(ctx, messages, emit);
      return;
    }
    console.warn('[chat] model stream failed mid-stream:', msg);
    await safeEmit(emit, { event: 'error', data: { error: msg.slice(0, 500) } });
    return;
  }

  const available = availableWidgetTypes(ctx);
  let widgets: ChatWidget[] = [];
  let actions: ChatAction[] = [];
  try {
    const sel: any = await chatJson<any>(SELECT_SYSTEM, {
      question: messages[messages.length - 1]?.content ?? '',
      reply: fullText,
      availableWidgetTypes: available,
      actionCatalogue: actionCatalogue(ctx),
      tabs: [...TAB_WHITELIST],
      navigatePrefixes: [...NAVIGATE_PREFIXES],
      caseId: ctx.caseId,
    });
    widgets = sanitizeWidgetTypes(sel?.widgetTypes, ctx, messages, available);
    actions = sanitizeActions(sel?.actions, ctx);
    const selected = widgets.map((w) => w.type);
    await safeEmit(emit, {
      event: 'reasoning',
      data: {
        tool: 'selectWidgets',
        summary: `Selected ${selected.length ? selected.join(', ') : 'none'}`,
      },
    });
  } catch (e) {
    console.warn(
      '[chat] widget selection failed, emitting empty widgets/actions:',
      e instanceof Error ? e.message : String(e),
    );
    widgets = [];
    actions = [];
  }
  await safeEmit(emit, { event: 'widgets', data: { widgets } });
  await safeEmit(emit, { event: 'actions', data: { actions } });
  await safeEmit(emit, { event: 'done', data: { reply: fullText } });
}

export async function streamChat(input: unknown, emit: ChatStreamEmit): Promise<void> {
  const prepared = await prepareChat(input);
  await runChatStream(prepared, emit);
}

/**
 * Assemble the full response from the stream (kept for tests/callers that
 * want one object; the HTTP route streams). Throws on a mid-stream error
 * event after the partial reply has been discarded here — route callers
 * should use streamChat to keep partial text.
 */
export async function handleChat(input: unknown): Promise<ChatResponse> {
  let reply = '';
  const reasoning: ReasoningEntry[] = [];
  let widgets: ChatWidget[] = [];
  let actions: ChatAction[] = [];
  let streamError: Error | null = null;
  await streamChat(input, async (evt: ChatStreamEvent) => {
    switch (evt.event) {
      case 'reasoning':
        reasoning.push(evt.data);
        break;
      case 'delta':
        reply += evt.data.text;
        break;
      case 'widgets':
        widgets = evt.data.widgets;
        break;
      case 'actions':
        actions = evt.data.actions;
        break;
      case 'done':
        reply = evt.data.reply;
        break;
      case 'error':
        streamError = new Error(evt.data.error);
        break;
    }
  });
  if (streamError) throw streamError;
  return { reply, reasoning, widgets, actions };
}

export const chat = handleChat;
