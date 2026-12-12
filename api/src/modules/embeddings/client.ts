import { config, hasGeminiKey } from '../../core/config.js';

/**
 * Gemini embedding client (free tier). Requests batchEmbedContents and
 * truncates+renormalizes to embeddingDims client-side (MRL-safe for this
 * model family), so storage stays small and consistent even if the API
 * returns full 3072-dim vectors.
 */

function normalizeTruncate(values: number[], dims: number): number[] {
  const v = values.slice(0, dims);
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

async function geminiPost<T>(action: string, body: unknown): Promise<T> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiEmbedModel}:${action}?key=${config.geminiApiKey}`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60_000);
      const res = await fetch(url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).finally(() => clearTimeout(timer));
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
      }
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 400)}`);
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!/429|5\d\d|abort|rate/i.test(msg) || attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!hasGeminiKey()) throw new Error('GEMINI_API_KEY not set in repo-root .env');
  const clean = texts.map((t) => (t.trim() ? t.trim().slice(0, 8000) : ' '));
  const out: number[][] = [];

  // Preferred: one batch call.
  try {
    const json: any = await geminiPost('batchEmbedContents', {
      requests: clean.map((text) => ({
        model: `models/${config.geminiEmbedModel}`,
        content: { parts: [{ text }] },
      })),
    });
    const embs: any[] = json?.embeddings ?? [];
    if (embs.length === clean.length) {
      return embs.map((e) => normalizeTruncate(e.values ?? [], config.embeddingDims));
    }
    throw new Error(`batch returned ${embs.length} embeddings for ${clean.length} texts`);
  } catch {
    // Fall back to sequential embedContent.
    out.length = 0;
    for (const text of clean) {
      const json: any = await geminiPost('embedContent', {
        content: { parts: [{ text }] },
      });
      out.push(normalizeTruncate(json?.embedding?.values ?? [], config.embeddingDims));
    }
    return out;
  }
}

export async function embedText(text: string): Promise<number[]> {
  const [v] = await embedTexts([text]);
  return v;
}

export function cosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return dot; // vectors are L2-normalized
}
