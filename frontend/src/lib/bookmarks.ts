/**
 * Per-user saved cases (bookmarks), stored server-side keyed by the
 * logged-in user (saved_cases table) — synced across browsers/devices.
 * Replaces the old browser-local localStorage list.
 */

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: 'include', ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any).error ?? `request failed (${res.status})`);
  return json as T;
}

export async function fetchSavedIds(): Promise<string[]> {
  const out = await req<{ savedCases: { caseId: string }[] }>('/api/me/saved');
  return out.savedCases.map((s) => s.caseId);
}

export async function saveCase(caseId: string): Promise<void> {
  await req('/api/me/saved', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ caseId }),
  });
}

export async function unsaveCase(caseId: string): Promise<void> {
  await req(`/api/me/saved/${encodeURIComponent(caseId)}`, { method: 'DELETE' });
}
