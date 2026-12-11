import type { cases, tokens } from '../../core/db/schema.js';

export type CaseRow = typeof cases.$inferSelect;
export type TokenRow = typeof tokens.$inferSelect;

export interface CaseListItem {
  id: string;
  status: CaseRow['status'];
  score: number;
  headline: string | null;
  summary: string | null;
  openedBy: string;
  openedAt: Date;
  updatedAt: Date;
  token: {
    mint: string;
    symbol: string | null;
    name: string | null;
    poolAddress: string;
    poolCreatedAt: Date | null;
  };
  codes: string[];
  findingCount: number;
}
