export interface ActorCluster {
  /** Stable key for AI mapping back: funder address, wallet address, or extractor address. */
  ref: string;
  kind: 'funder-cluster' | 'largest-holder' | 'top-extractor' | 'subject-wallet';
  wallets: string[];
  /** Deterministic on-chain description, also the fallback label. */
  statsLabel: string;
}

export interface ActorIdentityRow {
  wallet: string;
  displayName: string | null;
  labelKind: 'reported' | 'descriptive';
  confidence: 'high' | 'medium' | 'low';
  sources: { url: string; title: string | null; tier: string }[];
  note: string | null;
  explanation?: string | null;
}
