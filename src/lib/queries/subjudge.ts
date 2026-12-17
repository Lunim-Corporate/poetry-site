import "server-only";

import type { BookStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { getBooksPerSelection } from "@/lib/judgeAssignment";
import { formatJudgeShippingAddress } from "@/lib/judgeShipping";
import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";

const FINAL_SUBMITTED_STATUSES: BookStatus[] = [
  "SUB_FORWARDED",
  "SUB_POSTED",
  "MAIN_RECEIVED",
  "MAIN_REJECTED",
  "PRIZEWINNER",
];

export async function getSubJudgeDashboardData(
  userId: string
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

  const [assignedBooks, headJudge, latestSelection] = await Promise.all([
    prisma.book.findMany({
      where: {
        submission: {
          assignedJudgeId: user.judgeProfile.id,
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
            subReview: true,
            selectionId: true,
            selection: {
              select: { status: true },
            },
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
    prisma.selection.findFirst({
      where: { judgeId: user.judgeProfile.id },
      select: { reference: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const books = assignedBooks.map((book) => {
    const judgement = book.judgements[0];
    const siblingIds = book.submission.books.map((b) => b.id);
    const bookIndexFromApplicant = siblingIds.indexOf(book.id) + 1;
    const received = book.status !== "SUBMITTED";
    const passed = book.status === "SUB_REJECTED";
    const inSelection = Boolean(judgement?.selectionId);
    const selectionPosted = judgement?.selection?.status === "POSTED";
    const shortlisted =
      book.status === "SUB_SELECTED" ||
      book.status === "SUB_FORWARDED" ||
      book.status === "SUB_POSTED" ||
      book.status === "MAIN_RECEIVED" ||
      book.status === "PRIZEWINNER" ||
      inSelection;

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
      subReview: judgement?.subReview?.trim() ?? "",
      received,
      passed,
      shortlisted,
      inSelection,
      selectionPosted,
    };
  });

  const submitted = assignedBooks.some((book) =>
    FINAL_SUBMITTED_STATUSES.includes(book.status)
  );

  const headJudgeShipping = headJudge
    ? formatJudgeShippingAddress(
        headJudge.user.name,
        headJudge.address
      )
    : null;

  return {
    judgeName: user.name,
    judgeEmail: user.email,
    books,
    booksPerSelection: getBooksPerSelection(),
    submitted,
    headJudgeShipping,
    shortlistParcelReference: latestSelection?.reference ?? null,
  };
}
