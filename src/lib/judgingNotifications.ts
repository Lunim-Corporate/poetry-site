import "server-only";

import {
  longlistedMessages,
  notLonglistedMessages,
  notPrizewinnerMessages,
  notShortlistedMessages,
  prizewinnerMessages,
  sendBooksReceivedEmail,
  sendEmails,
  sendSelectionForwardedEmail,
  shortlistedMessages,
} from "@/lib/email";
import type { HeadJudgeStage } from "@/lib/headJudgeStage";
import { prisma } from "@/lib/prisma";
import { stageResultRecipients } from "@/lib/stageResultRecipients";

const HEAD_JUDGE_RECEIVED = ["MAIN_RECEIVED", "MAIN_REJECTED", "MAIN_ACCEPTED"];

function logFailure(what: string, error: unknown) {
  console.error(`[notifications] ${what} failed`, error);
}

/**
 * 1) Emails each entrant once every book in their submission has been
 * received by its filter judge. Safe to call repeatedly: each submission is
 * claimed via `receivedEmailSentAt` before sending.
 */
export async function notifySubmissionsReceived(bookIds: string[]) {
  try {
    const books = await prisma.book.findMany({
      where: { id: { in: [...new Set(bookIds)] } },
      select: { submissionId: true },
    });
    const submissionIds = [...new Set(books.map((book) => book.submissionId))];

    for (const submissionId of submissionIds) {
      const submission = await prisma.submission.findUnique({
        where: { id: submissionId },
        select: {
          reference: true,
          receivedEmailSentAt: true,
          competition: { select: { name: true } },
          entrant: { select: { name: true, email: true } },
          books: {
            select: { title: true, status: true },
            orderBy: { reference: "asc" },
          },
        },
      });
      if (
        !submission ||
        submission.receivedEmailSentAt ||
        submission.books.length === 0 ||
        submission.books.some((book) => book.status === "SUBMITTED")
      ) {
        continue;
      }

      const { count } = await prisma.submission.updateMany({
        where: { id: submissionId, receivedEmailSentAt: null },
        data: { receivedEmailSentAt: new Date() },
      });
      if (count === 0) continue;

      await sendBooksReceivedEmail({
        to: submission.entrant.email,
        name: submission.entrant.name,
        competitionName: submission.competition.name,
        reference: submission.reference,
        bookTitles: submission.books.map((book) => book.title),
      });
    }
  } catch (error) {
    logFailure("Books received email", error);
  }
}

/**
 * Filter-judge selections (touched by `bookIds`) whose every book has now been
 * received by the head judge, with the number of books in each.
 */
export async function fullyReceivedFilterSelections(
  bookIds: string[],
  competitionId: string
): Promise<{ selectionId: string; judgeId: string; bookCount: number }[]> {
  const books = await prisma.book.findMany({
    where: { id: { in: [...new Set(bookIds)] } },
    select: { submission: { select: { assignedJudgeId: true } } },
  });
  const judgeIds = [
    ...new Set(
      books
        .map((book) => book.submission.assignedJudgeId)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  const received: { selectionId: string; judgeId: string; bookCount: number }[] =
    [];
  for (const judgeId of judgeIds) {
    const selection = await prisma.selection.findUnique({
      where: { judgeId_competitionId: { judgeId, competitionId } },
      select: { id: true },
    });
    if (!selection) continue;

    const selectionBooks = await prisma.book.findMany({
      where: {
        status: {
          in: ["SUB_ACCEPTED", "MAIN_RECEIVED", "MAIN_REJECTED", "MAIN_ACCEPTED"],
        },
        submission: { assignedJudgeId: judgeId, competitionId },
      },
      select: { status: true },
    });
    if (
      selectionBooks.length > 0 &&
      selectionBooks.every((book) => HEAD_JUDGE_RECEIVED.includes(book.status))
    ) {
      received.push({
        selectionId: selection.id,
        judgeId,
        bookCount: selectionBooks.length,
      });
    }
  }
  return received;
}

/**
 * Once the head judge has received every book in a filter judge's selection,
 * the books must have been posted, so mark the selection POSTED if the filter
 * judge hadn't already.
 */
export async function markReceivedFilterSelectionsPosted(
  bookIds: string[],
  competitionId: string
) {
  const received = await fullyReceivedFilterSelections(bookIds, competitionId);
  if (received.length === 0) return;
  await prisma.selection.updateMany({
    where: {
      id: { in: received.map((selection) => selection.selectionId) },
      status: "SELECTED",
    },
    data: { status: "POSTED" },
  });
}

/**
 * 2) Emails each filter judge once the head judge has received every book in
 * their selection. Claimed via `Selection.forwardedEmailSentAt`.
 */
export async function notifySelectionsForwarded(
  bookIds: string[],
  competitionId: string
) {
  try {
    const received = await fullyReceivedFilterSelections(bookIds, competitionId);

    for (const { selectionId, bookCount } of received) {
      const { count } = await prisma.selection.updateMany({
        where: { id: selectionId, forwardedEmailSentAt: null },
        data: { forwardedEmailSentAt: new Date() },
      });
      if (count === 0) continue;

      const selection = await prisma.selection.findUniqueOrThrow({
        where: { id: selectionId },
        select: {
          reference: true,
          competition: { select: { name: true } },
          judge: { select: { user: { select: { name: true, email: true } } } },
        },
      });

      await sendSelectionForwardedEmail({
        to: selection.judge.user.email,
        name: selection.judge.user.name,
        competitionName: selection.competition.name,
        selectionReference: selection.reference,
        bookCount,
      });
    }
  } catch (error) {
    logFailure("Selection forwarded email", error);
  }
}

/** 3–5) Emails every affected entrant the outcome of a head judge stage. */
export async function notifyStageResults(
  stage: Exclude<HeadJudgeStage, "finalised">,
  competitionId: string,
  mainJudgeUserId: string
) {
  try {
    const [competition, books] = await Promise.all([
      prisma.competition.findUnique({
        where: { id: competitionId },
        select: { name: true },
      }),
      prisma.book.findMany({
        where: { submission: { competitionId } },
        select: {
          title: true,
          submission: {
            select: {
              entrant: { select: { id: true, name: true, email: true } },
            },
          },
          judgements: {
            where: { judgeId: mainJudgeUserId },
            select: { prize: { select: { name: true, prizeType: true } } },
          },
        },
        orderBy: [{ submission: { createdAt: "asc" } }, { reference: "asc" }],
      }),
    ]);
    if (!competition) return;

    const recipients = stageResultRecipients(
      stage,
      books.map((book) => ({
        entrantId: book.submission.entrant.id,
        entrantName: book.submission.entrant.name,
        entrantEmail: book.submission.entrant.email,
        title: book.title,
        prize: book.judgements[0]?.prize ?? null,
      }))
    );

    const name = competition.name;
    const messages =
      recipients.kind === "prizes"
        ? [
            ...prizewinnerMessages(name, recipients.successful),
            ...notPrizewinnerMessages(name, recipients.unsuccessful),
          ]
        : stage === "longlist"
          ? [
              ...longlistedMessages(name, recipients.successful),
              ...notLonglistedMessages(name, recipients.unsuccessful),
            ]
          : [
              ...shortlistedMessages(name, recipients.successful),
              ...notShortlistedMessages(name, recipients.unsuccessful),
            ];

    await sendEmails(messages);
  } catch (error) {
    logFailure(`${stage} results emails`, error);
  }
}
