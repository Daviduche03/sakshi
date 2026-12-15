export interface TokenDelta {
  mint: string;
  account: string;
  owner: string | null;
  deltaUi: number;
  decimals: number;
}

export interface AccountDelta {
  address: string;
  solDeltaLamports: number;
  tokenDeltas: TokenDelta[];
}

export interface ParsedTransfer {
  kind: 'sol' | 'token';
  source: string;
  destination: string;
  amountSol?: number;
  amountUi?: number;
  mint?: string;
  authority?: string | null;
}

export interface ParsedTxFlow {
  signature: string;
  slot: number | null;
  blockTime: Date | null;
  feePayer: string | null;
  feeSol: number | null;
  /** Balance-change reconstruction (works for any tx incl. program CPIs). */
  deltas: AccountDelta[];
  /** Instruction-level transfers where the program exposed them. */
  transfers: ParsedTransfer[];
  logMessages: string[];
}

export type EndpointKind =
  | 'wallet'
  | 'token-account'
  | 'program-or-pool'
  | 'unknown';

export interface ClassifiedAccount {
  address: string;
  kind: EndpointKind;
  ownerProgram: string | null;
  tokenOwner: string | null;
  tokenMint: string | null;
}

export interface ForwardHop {
  fromWallet: string;
  signature: string;
  blockTime: string | null;
  edges: { to: string; endpoint: ClassifiedAccount | null; solAmount: number | null; tokenAmount: number | null; mint: string | null }[];
  error?: string;
}

export interface TraceNarrative {
  title: string;
  narrative: string;
  keyQuestions: string[];
  model: string;
  generatedAt: string;
}

export interface TransactionTraceReport {
  /** AI-written explanation of the observed flow (null without an AI key). */
  narrative?: TraceNarrative | null;
  kind: 'transaction';
  signature: string;
  slot: number | null;
  blockTime: string | null;
  feePayer: string | null;
  summary: {
    totalSolExtracted: number;
    topExtractor: { address: string; solDelta: number } | null;
    topSource: { address: string; solDelta: number } | null;
    tokenMintsMoved: string[];
  };
  /** Observed balance movements. Intent (hack vs legit withdrawal) is NOT asserted. */
  solGainers: { address: string; solDelta: number; endpoint: ClassifiedAccount | null }[];
  solLosers: { address: string; solDelta: number; endpoint: ClassifiedAccount | null }[];
  tokenMovers: { mint: string; from: string; to: string; deltaUi: number }[];
  parsedTransfers: ParsedTransfer[];
  forwardHops: ForwardHop[];
  forwardErrors: string[];
  method: string;
  generatedAt: string;
}

export interface WalletProfileReport {
  kind: 'wallet';
  address: string;
  existsOnChain: boolean;
  solBalance: number | null;
  funding: { fundedBy: string | null; fundedAt: string | null; amountSol: number | null; truncated: boolean; source: string } | null;
  topTokenBalances: { mint: string; amountUi: number; symbol: string | null; name: string | null; priceUsd: number | null; valueUsd: number | null }[];
  dbLinks: {
    fundedByMe: string[];
    siblingsViaFunder: string[];
    cases: { caseId: string; tokenMint: string; symbol: string | null; score: number; status: string; roles: string[] }[];
  };
  recentSignatures: { signature: string; blockTime: string | null; err: boolean; kind: string; solDeltaSol: number | null; counterparty: string | null }[];
  generatedAt: string;
}
