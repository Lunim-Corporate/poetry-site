import "server-only";

import { headJudgeStageFromStatus } from "@/lib/headJudgeStage";
import { prisma } from "@/lib/prisma";
import type {
  JudgeDashboardData,
  SubJudgeSubmissionStatus,
} from "@/types/judge-dashboard";

function statusFromSelection(
  selectionStatus: string | undefined
): SubJudgeSubmissionStatus {
  if (selectionStatus === "POSTED") return "posted";
  if (selectionStatus === "SELECTED") return "selected";
  return "pending";
}

const SHORTLISTED_STATUSES = new Set([
  "SUB_ACCEPTED",
  "MAIN_RECEIVED",
  "MAIN_REJECTED",
  "MAIN_ACCEPTED",
]);

export async function getJudgeDashboardData(
  competitionId: string
): Promise<JudgeDashboardData> {
  const [subJudges, prizes, mainJudge, books] = await Promise.all([
    prisma.judgeProfile.findMany({
      where: {
        assignmentOrder: { not: null },
        user: { role: "SUBJUDGE" },
      },
      select: {
        id: true,
        assignmentOrder: true,
        user: {
          select: { name: true },
        },
        selections: {
          where: { competitionId },
          select: { status: true },
        },
      },
      orderBy: [{ assignmentOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.prize.findMany({
      select: {
        id: true,
        name: true,
        quantity: true,
        displayOrder: true,
        parentPrizeId: true,
        prizeType: true,
      },
      orderBy: { displayOrder: "desc" },
    }),
    prisma.user.findFirst({
      where: { role: "JUDGE" },
      select: {
        id: true,
        judgeProfile: {
          select: {
            id: true,
            selections: {
              where: { competitionId },
              select: { status: true },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.book.findMany({
      where: {
        submission: {
          competitionId,
        },
      },
      select: {
        id: true,
        title: true,
        status: true,
        reference: true,
        judgements: {
          select: {
            judgeId: true,
            review: true,
            prizeId: true,
            accepted: true,
          },
        },
        submission: {
          select: {
            reference: true,
            createdAt: true,
            entrant: {
              select: { name: true },
            },
            assignedJudge: {
              select: {
                id: true,
                user: { select: { name: true, id: true } },
                selections: {
                  where: { competitionId },
                  select: { id: true, status: true },
                },
              },
            },
            books: {
              select: { id: true, createdAt: true },
              orderBy: { createdAt: "asc" },
            },
            checkout: {
              select: { expectedAmountPence: true },
            },
          },
        },
      },
      orderBy: [
        { submission: { createdAt: "asc" } },
        { createdAt: "asc" },
      ],
    }),
  ]);

  const mainJudgeUserId = mainJudge?.id ?? null;
  const stage = headJudgeStageFromStatus(
    mainJudge?.judgeProfile?.selections[0]?.status
  );

  return {
    competitionId,
    subJudges: subJudges.map((judge) => ({
      id: judge.id,
      name: judge.user.name,
      status: statusFromSelection(judge.selections[0]?.status),
    })),
    prizes,
    stage,
    finalized: stage === "finalised",
    books: books.map((book) => {
      const assignedJudge = book.submission.assignedJudge;
      const filterJudgeUserId = assignedJudge?.user.id;
      const filterJudgement = filterJudgeUserId
        ? book.judgements.find((j) => j.judgeId === filterJudgeUserId) ?? null
        : null;
      const mainJudgement = mainJudgeUserId
        ? book.judgements.find((j) => j.judgeId === mainJudgeUserId) ?? null
        : null;
      const filterSelection = assignedJudge?.selections[0] ?? null;
      const inSelection =
        filterSelection !== null && SHORTLISTED_STATUSES.has(book.status);
      const siblingIds = book.submission.books.map((b) => b.id);
      const bookIndexFromApplicant = siblingIds.indexOf(book.id) + 1;
      const bookCount = Math.max(siblingIds.length, 1);
      const checkoutPence = book.submission.checkout?.expectedAmountPence;
      const chargeAmountGBP =
        typeof checkoutPence === "number" && checkoutPence > 0
          ? checkoutPence / bookCount / 100
          : null;

      return {
        id: book.id,
        applicantName: book.submission.entrant.name,
        reference: book.submission.reference,
        bookNumber: book.reference,
        bookTitle: book.title,
        dateReceived: book.submission.createdAt.toISOString(),
        status: book.status,
        filterJudgeId: assignedJudge?.id ?? null,
        filterJudgeName: assignedJudge?.user.name ?? null,
        subReview: filterJudgement?.review?.trim() ?? "",
        mainReview: mainJudgement?.review?.trim() ?? "",
        booksFromApplicant: siblingIds.length,
        bookIndexFromApplicant: Math.max(bookIndexFromApplicant, 1),
        inSelection,
        selectionStatus:
          inSelection && filterSelection ? filterSelection.status : null,
        prizeId: mainJudgement?.prizeId ?? null,
        accepted: mainJudgement?.accepted ?? null,
        chargeAmountGBP,
      };
    }),
  };
}
