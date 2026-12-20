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
  /** Shortlist selected — status SUB_ACCEPTED (or later). */
  shortlisted: boolean;
  /** Shortlisted, and this filter judge has submitted their Selection for the competition. */
  inSelection: boolean;
  /** True when that Selection's status is POSTED. */
  selectionPosted: boolean;
};

export type SubJudgeDashboardData = {
  /** Competition these books belong to; passed back with every action. */
  competitionId: string;
  judgeName: string;
  judgeEmail: string;
  books: SubJudgeDashboardBook[];
  /** Max books in a submitted selection (the competition's booksPerSelection). */
  booksPerSelection: number;
  /** True once the shortlist has been submitted to the head judge (a Selection exists). */
  submitted: boolean;
  headJudgeShipping: ShippingAddress | null;
  /** From Selection.reference once a selection has been submitted. */
  shortlistParcelReference: string | null;
};
