import type { BookStatus, SelectionStatus } from "@prisma/client";

export type SubJudgeSubmissionStatus = "pending" | "selected" | "posted";

export type JudgeSubJudgeSubmission = {
  id: string;
  name: string;
  status: SubJudgeSubmissionStatus;
};

export type JudgeDashboardPrize = {
  id: string;
  name: string;
  quantity: number;
  displayOrder: number;
  /** Child awards consume a slot of this parent (e.g. Shortlist → Longlist). */
  parentPrizeId: string | null;
};

export type JudgeDashboardBook = {
  id: string;
  applicantName: string;
  /** Shared entry reference for the submission. */
  reference: string;
  /** Book number within the submission (e.g. "1"). */
  bookNumber: string;
  bookTitle: string;
  /** ISO datetime from submission.createdAt (display truncates to date). */
  dateReceived: string;
  status: BookStatus;
  filterJudgeId: string | null;
  filterJudgeName: string | null;
  /** Filter judge sub-review when available. */
  subReview: string;
  /** Main judge notes. */
  mainReview: string;
  booksFromApplicant: number;
  bookIndexFromApplicant: number;
  /** Book belongs to a filter-judge Selection. */
  inSelection: boolean;
  selectionId: string | null;
  selectionStatus: SelectionStatus | null;
  /** Prize assigned on the selection judgement, if any. */
  prizeId: string | null;
  /** Main-judge judgement.selected (null when no main judgement yet). */
  selected: boolean | null;
  /** Entry fee attributed to this book (GBP), from its checkout when paid. */
  chargeAmountGBP: number | null;
};

export type JudgeDashboardData = {
  subJudges: JudgeSubJudgeSubmission[];
  books: JudgeDashboardBook[];
  prizes: JudgeDashboardPrize[];
  /** True when the main judge has created a FINALISED selection. */
  finalized: boolean;
};
