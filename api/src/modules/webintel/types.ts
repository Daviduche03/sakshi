export type SourceTier = 'primary' | 'reporting' | 'social' | 'web';

export interface WebResult {
  url: string;
  title: string | null;
  description: string | null;
  markdown: string | null;
  source: 'web' | 'news';
  tier: SourceTier;
}

export interface CollectResult {
  skipped: boolean;
  reason?: string;
  added: number;
  urls: string[];
  queries: string[];
}
