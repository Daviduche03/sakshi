export interface SemanticMatch {
  caseId: string;
  score: number;
  kind: string;
  subjectType: string;
  subjectId: string;
  headline: string | null;
  status: string;
  caseScore: number;
}
