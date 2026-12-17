import type { BookStatus } from "@prisma/client";

import type { ShippingAddress } from "@/components/ShippingAddressPanel";

export type SubJudgeDashboardBook = {
  id: string;
  applicantName: string;
  /** Shared entry reference for the submission. */
  reference: string;
  /** Book number within the submission (e.g. "1"). */
  bookNumber: string;
  bookTitle: string;
  /** ISO datetime from submission.createdAt (display truncates to date). */
  dateReceived: string;
  booksFromApplicant: number;
  bookIndexFromApplicant: number;
  status: BookStatus;
  subReview: string;
  /** Book has been marked received (status beyond SUBMITTED). */
  received: boolean;
  /** Pass selected — status SUB_REJECTED. */
  passed: boolean;
  /** Shortlist selected — status SUB_SELECTED (or later). */
  shortlisted: boolean;
  /** Linked to this filter judge's Selection via judgement.selectionId. */
  inSelection: boolean;
  /** True when that Selection's status is POSTED. */
  selectionPosted: boolean;
};

export type SubJudgeDashboardData = {
  judgeName: string;
  judgeEmail: string;
  books: SubJudgeDashboardBook[];
  /** Max books in a submitted selection (from BOOKS_PER_SELECTION). */
  booksPerSelection: number;
  /** True once the shortlist has been submitted to the head judge. */
  submitted: boolean;
  headJudgeShipping: ShippingAddress | null;
  /** From Selection.reference once a selection has been submitted. */
  shortlistParcelReference: string | null;
};
