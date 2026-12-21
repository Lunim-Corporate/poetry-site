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
 * 2) Emails each filter judge once the head judge has received every book in
 * their selection. Claimed via `Selection.forwardedEmailSentAt`.
 */
export async function notifySelectionsForwarded(
  bookIds: string[],
  competitionId: string
) {
  try {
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

    for (const judgeId of judgeIds) {
      const selection = await prisma.selection.findUnique({
        where: { judgeId_competitionId: { judgeId, competitionId } },
        select: {
          id: true,
          reference: true,
          forwardedEmailSentAt: true,
          competition: { select: { name: true } },
          judge: { select: { user: { select: { name: true, email: true } } } },
        },
      });
      if (!selection || selection.forwardedEmailSentAt) continue;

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
        selectionBooks.length === 0 ||
        selectionBooks.some((book) => !HEAD_JUDGE_RECEIVED.includes(book.status))
      ) {
        continue;
      }

      const { count } = await prisma.selection.updateMany({
        where: { id: selection.id, forwardedEmailSentAt: null },
        data: { forwardedEmailSentAt: new Date() },
      });
      if (count === 0) continue;

      await sendSelectionForwardedEmail({
        to: selection.judge.user.email,
        name: selection.judge.user.name,
        competitionName: selection.competition.name,
        selectionReference: selection.reference,
        bookCount: selectionBooks.length,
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
