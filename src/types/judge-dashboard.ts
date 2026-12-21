import type { BookStatus, PrizeType, SelectionStatus } from "@prisma/client";

import type { HeadJudgeStage } from "@/lib/headJudgeStage";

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
  prizeType: PrizeType;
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
  /** Shortlisted, and its filter judge has submitted their Selection for this competition. */
  inSelection: boolean;
  selectionStatus: SelectionStatus | null;
  /** Prize assigned on the main-judge judgement, if any. */
  prizeId: string | null;
  /** Main-judge judgement.accepted (null when no main judgement yet). */
  accepted: boolean | null;
  /** Entry fee attributed to this book (GBP), from its checkout when paid. */
  chargeAmountGBP: number | null;
};

export type JudgeDashboardData = {
  /** Competition these books belong to; passed back with every action. */
  competitionId: string;
  subJudges: JudgeSubJudgeSubmission[];
  books: JudgeDashboardBook[];
  prizes: JudgeDashboardPrize[];
  /** Head judge submission stage, from their Selection status for this competition. */
  stage: HeadJudgeStage;
  /** True once the final stage has been submitted (Selection status SELECTED). */
  finalized: boolean;
};
