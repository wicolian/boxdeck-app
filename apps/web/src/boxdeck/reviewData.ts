import { useDeck } from "./data";

export type ReviewState = "needsYou" | "reviewing" | "waiting" | "done" | "skipped";
interface Finding {
  number: number;
  severity: string | null;
  file: string | null;
  text: string;
}
export interface Review {
  id: string;
  title: string | null;
  author: string | null;
  repo: string;
  number: number;
  url: string;
  state: ReviewState;
  since: number | null;
  head: string | null;
  headPushedAt: number | null;
  round: number | null;
  threadId: string | null;
  verdict: "approved" | "changesRequested" | "commented" | "failed" | null;
  sentence: string | null;
  reason: string | null;
  findings: Finding[] | null;
  approvalEligible: boolean;
  draft: boolean;
  priority: boolean;
  prState: "open" | "merged" | "closed";
  actions: ("approve" | "skip" | "resume" | "next" | "order")[];
}
export interface ReviewIndex {
  t: number;
  enabled: boolean;
  checkedAt: number | null;
  stale: boolean;
  reviewerRunning: boolean | null;
  needsYou: number | null;
  reviews: Review[];
}
export function useReviews() {
  return useDeck<ReviewIndex>("mind/reviews", 30000);
}
