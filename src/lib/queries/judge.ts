import "server-only";

import { prisma } from "@/lib/prisma";
import { getCurrentCompetition } from "@/lib/competition";
import type {
  JudgeDashboardData,
  SubJudgeSubmissionStatus,
} from "@/types/judge-dashboard";

function statusFromSelection(
  selectionStatus: string | undefined
): SubJudgeSubmissionStatus {
  if (selectionStatus === "POSTED") return "posted";
  if (selectionStatus === "FORWARDED") return "selected";
  return "pending";
}

export async function getJudgeDashboardData(): Promise<JudgeDashboardData> {
  const competition = await getCurrentCompetition();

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
          where: { status: { in: ["FORWARDED", "POSTED"] } },
          orderBy: { createdAt: "desc" },
          take: 1,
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
      },
      orderBy: { displayOrder: "desc" },
    }),
    prisma.user.findFirst({
      where: { role: "JUDGE" },
      select: { id: true, judgeProfile: { select: { id: true } } },
      orderBy: { createdAt: "asc" },
    }),
    competition
      ? prisma.book.findMany({
          where: {
            submission: {
              competitionId: competition.id,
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
                subReview: true,
                mainReview: true,
                prizeId: true,
                selected: true,
                selectionId: true,
                selection: {
                  select: {
                    id: true,
                    status: true,
                  },
                },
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
        })
      : Promise.resolve([]),
  ]);

  const mainJudgeUserId = mainJudge?.id ?? null;
  const mainJudgeProfileId = mainJudge?.judgeProfile?.id ?? null;
  const finalized = mainJudgeProfileId
    ? Boolean(
        await prisma.selection.findFirst({
          where: { judgeId: mainJudgeProfileId, status: "FINALISED" },
          select: { id: true },
        })
      )
    : false;

  return {
    subJudges: subJudges.map((judge) => ({
      id: judge.id,
      name: judge.user.name,
      status: statusFromSelection(judge.selections[0]?.status),
    })),
    prizes,
    finalized,
    books: books.map((book) => {
      const filterJudgeUserId = book.submission.assignedJudge?.user.id;
      const filterJudgement =
        (filterJudgeUserId
          ? book.judgements.find((j) => j.judgeId === filterJudgeUserId)
          : null) ??
        book.judgements.find((j) => j.selectionId) ??
        null;
      const mainJudgement = mainJudgeUserId
        ? book.judgements.find((j) => j.judgeId === mainJudgeUserId) ?? null
        : null;
      const selection =
        filterJudgement?.selection ??
        book.judgements.find((j) => j.selectionId)?.selection ??
        null;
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
        filterJudgeId: book.submission.assignedJudge?.id ?? null,
        filterJudgeName: book.submission.assignedJudge?.user.name ?? null,
        subReview: filterJudgement?.subReview?.trim() ?? "",
        mainReview: mainJudgement?.mainReview?.trim() ?? "",
        booksFromApplicant: siblingIds.length,
        bookIndexFromApplicant: Math.max(bookIndexFromApplicant, 1),
        inSelection: Boolean(selection?.id ?? filterJudgement?.selectionId),
        selectionId: selection?.id ?? filterJudgement?.selectionId ?? null,
        selectionStatus: selection?.status ?? null,
        prizeId: mainJudgement?.prizeId ?? null,
        selected: mainJudgement?.selected ?? null,
        chargeAmountGBP,
      };
    }),
  };
}
