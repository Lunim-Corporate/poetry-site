import "server-only";

import { prisma } from "@/lib/prisma";
import { getBooksPerSelection } from "@/lib/judgingCompetition";
import { formatJudgeShippingAddress } from "@/lib/judgeShipping";
import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";

export async function getSubJudgeDashboardData(
  userId: string,
  competitionId: string
): Promise<SubJudgeDashboardData | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      judgeProfile: {
        select: { id: true },
      },
    },
  });

  if (!user || user.role !== "SUBJUDGE" || !user.judgeProfile) {
    return null;
  }

  const judgeProfileId = user.judgeProfile.id;

  const [assignedBooks, headJudge, selection] = await Promise.all([
    prisma.book.findMany({
      where: {
        submission: {
          assignedJudgeId: judgeProfileId,
          competitionId,
        },
      },
      select: {
        id: true,
        title: true,
        status: true,
        reference: true,
        createdAt: true,
        submission: {
          select: {
            reference: true,
            createdAt: true,
            entrant: {
              select: { name: true },
            },
            books: {
              select: { id: true, createdAt: true },
              orderBy: { createdAt: "asc" },
            },
          },
        },
        judgements: {
          where: { judgeId: userId },
          select: {
            review: true,
          },
          take: 1,
        },
      },
      orderBy: [
        { submission: { createdAt: "asc" } },
        { createdAt: "asc" },
      ],
    }),
    prisma.judgeProfile.findFirst({
      where: {
        user: { role: "JUDGE" },
      },
      select: {
        address: true,
        user: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.selection.findUnique({
      where: {
        judgeId_competitionId: { judgeId: judgeProfileId, competitionId },
      },
      select: { reference: true, status: true },
    }),
  ]);

  const submitted = selection !== null;
  const selectionPosted = selection?.status === "POSTED";

  const books = assignedBooks.map((book) => {
    const judgement = book.judgements[0];
    const siblingIds = book.submission.books.map((b) => b.id);
    const bookIndexFromApplicant = siblingIds.indexOf(book.id) + 1;
    const received = book.status !== "SUBMITTED";
    const passed = book.status === "SUB_REJECTED";
    const shortlisted =
      book.status === "SUB_ACCEPTED" ||
      book.status === "MAIN_RECEIVED" ||
      book.status === "MAIN_REJECTED" ||
      book.status === "MAIN_ACCEPTED";
    const inSelection = submitted && shortlisted;

    return {
      id: book.id,
      applicantName: book.submission.entrant.name,
      reference: book.submission.reference,
      bookNumber: book.reference,
      bookTitle: book.title,
      dateReceived: book.submission.createdAt.toISOString(),
      booksFromApplicant: siblingIds.length,
      bookIndexFromApplicant: Math.max(bookIndexFromApplicant, 1),
      status: book.status,
      subReview: judgement?.review?.trim() ?? "",
      received,
      passed,
      shortlisted,
      inSelection,
      selectionPosted: inSelection && selectionPosted,
    };
  });

  const headJudgeShipping = headJudge
    ? formatJudgeShippingAddress(
        headJudge.user.name,
        headJudge.address
      )
    : null;

  return {
    competitionId,
    judgeName: user.name,
    judgeEmail: user.email,
    books,
    booksPerSelection: await getBooksPerSelection(competitionId),
    submitted,
    headJudgeShipping,
    shortlistParcelReference: selection?.reference ?? null,
  };
}
