"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { Prisma } from "@prisma/client";

import { auth } from "@/auth";
import {
  buildSelectionReference,
  getBooksPerSelection,
  getCompetitionOrThrow,
} from "@/lib/judgingCompetition";
import { notifySubmissionsReceived } from "@/lib/judgingNotifications";
import { prisma } from "@/lib/prisma";

type SubJudgeActorOptions = {
  /** Competition shown on the dashboard; every action is limited to it. */
  competitionId: string;
  /** When the caller is ADMIN, act as this filter-judge user. */
  asJudgeUserId?: string;
};

const SUBMITTED_MESSAGE = "Your shortlist has already been submitted.";

async function requireSubJudge(options: SubJudgeActorOptions) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    throw new Error("You must be signed in.");
  }

  if (!options?.competitionId) {
    throw new Error("Choose a competition before making changes.");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      judgeProfile: { select: { id: true } },
    },
  });

  if (!user) {
    throw new Error("Only filter judges can update these entries.");
  }

  if (user.role === "ADMIN") {
    const asJudgeUserId = options.asJudgeUserId;
    if (!asJudgeUserId) {
      throw new Error("Select a filter judge view before making changes.");
    }

    const target = await prisma.user.findUnique({
      where: { id: asJudgeUserId },
      select: {
        id: true,
        role: true,
        judgeProfile: { select: { id: true } },
      },
    });

    if (!target || target.role !== "SUBJUDGE" || !target.judgeProfile) {
      throw new Error("Filter judge not found.");
    }

    return {
      userId: target.id,
      judgeProfileId: target.judgeProfile.id,
      competitionId: options.competitionId,
    };
  }

  if (user.role !== "SUBJUDGE" || !user.judgeProfile) {
    throw new Error("Only filter judges can update these entries.");
  }

  return {
    userId: user.id,
    judgeProfileId: user.judgeProfile.id,
    competitionId: options.competitionId,
  };
}

async function hasSubmittedSelection(
  judgeProfileId: string,
  competitionId: string
): Promise<boolean> {
  const selection = await prisma.selection.findUnique({
    where: { judgeId_competitionId: { judgeId: judgeProfileId, competitionId } },
    select: { id: true },
  });
  return selection !== null;
}

async function assertNotSubmitted(judgeProfileId: string, competitionId: string) {
  if (await hasSubmittedSelection(judgeProfileId, competitionId)) {
    throw new Error(SUBMITTED_MESSAGE);
  }
}

function assignedBookWhere(
  judgeProfileId: string,
  competitionId: string
): Prisma.BookWhereInput {
  return { submission: { assignedJudgeId: judgeProfileId, competitionId } };
}

async function assertBookAssignedToJudge(
  bookId: string,
  judgeProfileId: string,
  competitionId: string
) {
  const book = await prisma.book.findFirst({
    where: { id: bookId, ...assignedBookWhere(judgeProfileId, competitionId) },
    select: {
      id: true,
      status: true,
    },
  });

  if (!book) {
    throw new Error("Book not found in your assigned queue.");
  }

  return book;
}

async function findAssignedBook(
  bookId: string,
  judgeProfileId: string,
  competitionId: string
) {
  return prisma.book.findFirst({
    where: { id: bookId, ...assignedBookWhere(judgeProfileId, competitionId) },
    select: { id: true, status: true },
  });
}

export async function saveSubJudgeReview(
  bookId: string,
  feedback: string,
  options: SubJudgeActorOptions
) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId, competitionId);
  await assertNotSubmitted(judgeProfileId, competitionId);

  if (book.status === "SUBMITTED") {
    throw new Error("Mark the book as received before writing a review.");
  }

  const trimmed = feedback.trim();

  await prisma.judgement.upsert({
    where: {
      bookId_judgeId: { bookId, judgeId: userId },
    },
    create: {
      bookId,
      judgeId: userId,
      review: trimmed || null,
    },
    update: {
      review: trimmed || null,
    },
  });

  revalidatePath("/dashboard");
}

export async function setSubJudgeReceived(
  bookId: string,
  received: boolean,
  options: SubJudgeActorOptions
) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId, competitionId);
  await assertNotSubmitted(judgeProfileId, competitionId);

  if (received) {
    if (book.status !== "SUBMITTED") {
      return;
    }

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "SUB_RECEIVED" },
    });
    after(() => notifySubmissionsReceived([bookId]));
  } else {
    if (
      book.status !== "SUB_RECEIVED" &&
      book.status !== "SUB_REJECTED" &&
      book.status !== "SUB_ACCEPTED"
    ) {
      throw new Error("This book can no longer be marked as not received.");
    }

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUBMITTED" },
      }),
      prisma.judgement.updateMany({
        where: { bookId, judgeId: userId },
        data: {
          accepted: false,
          judgedAt: null,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

/** Bulk reset → SUBMITTED. Skips books already reset or locked. Never throws per-book. */
export async function bulkSubJudgeReset(
  bookIds: string[],
  options: SubJudgeActorOptions
) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  if (await hasSubmittedSelection(judgeProfileId, competitionId)) return;
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const book = await findAssignedBook(bookId, judgeProfileId, competitionId);
    if (!book) continue;
    if (
      book.status !== "SUB_RECEIVED" &&
      book.status !== "SUB_REJECTED" &&
      book.status !== "SUB_ACCEPTED"
    ) {
      continue;
    }

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUBMITTED" },
      }),
      prisma.judgement.updateMany({
        where: { bookId, judgeId: userId },
        data: {
          accepted: false,
          judgedAt: null,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

/** Bulk mark received. Skips books already received or locked. Never throws per-book. */
export async function bulkSubJudgeMarkReceived(
  bookIds: string[],
  options: SubJudgeActorOptions
) {
  const { judgeProfileId, competitionId } = await requireSubJudge(options);
  if (await hasSubmittedSelection(judgeProfileId, competitionId)) return;
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const book = await findAssignedBook(bookId, judgeProfileId, competitionId);
    if (!book || book.status !== "SUBMITTED") continue;

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "SUB_RECEIVED" },
    });
  }

  after(() => notifySubmissionsReceived(uniqueIds));
  revalidatePath("/dashboard");
}

/** Bulk reject → SUB_REJECTED. Skips already rejected or locked. Never throws per-book. */
export async function bulkSubJudgeReject(
  bookIds: string[],
  options: SubJudgeActorOptions
) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  if (await hasSubmittedSelection(judgeProfileId, competitionId)) return;
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const book = await findAssignedBook(bookId, judgeProfileId, competitionId);
    if (!book || book.status === "SUB_REJECTED") continue;

    const existing = await prisma.judgement.findUnique({
      where: {
        bookId_judgeId: { bookId, judgeId: userId },
      },
    });

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_REJECTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          review: existing?.review ?? null,
          judgedAt: new Date(),
          accepted: false,
        },
        update: {
          judgedAt: new Date(),
          accepted: false,
        },
      }),
    ]);
  }

  after(() => notifySubmissionsReceived(uniqueIds));
  revalidatePath("/dashboard");
}

/** Bulk select → SUB_ACCEPTED. Skips already selected, full shortlist, or locked. Never throws per-book. */
export async function bulkSubJudgeSelect(
  bookIds: string[],
  options: SubJudgeActorOptions
) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  if (await hasSubmittedSelection(judgeProfileId, competitionId)) return;
  const uniqueIds = [...new Set(bookIds)];
  const capacity = await getBooksPerSelection(competitionId);

  for (const bookId of uniqueIds) {
    const book = await findAssignedBook(bookId, judgeProfileId, competitionId);
    if (!book || book.status === "SUB_ACCEPTED") continue;

    const selectedCount = await prisma.book.count({
      where: {
        id: { not: bookId },
        status: "SUB_ACCEPTED",
        ...assignedBookWhere(judgeProfileId, competitionId),
      },
    });
    if (selectedCount >= capacity) continue;

    const existing = await prisma.judgement.findUnique({
      where: {
        bookId_judgeId: { bookId, judgeId: userId },
      },
    });

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_ACCEPTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          review: existing?.review ?? null,
          judgedAt: null,
          accepted: true,
        },
        update: {
          accepted: true,
          judgedAt: null,
        },
      }),
    ]);
  }

  after(() => notifySubmissionsReceived(uniqueIds));
  revalidatePath("/dashboard");
}

export async function setSubJudgePassed(
  bookId: string,
  passed: boolean,
  options: SubJudgeActorOptions
) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId, competitionId);
  await assertNotSubmitted(judgeProfileId, competitionId);

  if (book.status === "SUBMITTED") {
    throw new Error("Mark the book as received before rejecting.");
  }

  const existing = await prisma.judgement.findUnique({
    where: {
      bookId_judgeId: { bookId, judgeId: userId },
    },
  });

  if (passed) {
    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_REJECTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          review: existing?.review ?? null,
          judgedAt: new Date(),
          accepted: false,
        },
        update: {
          judgedAt: new Date(),
          accepted: false,
        },
      }),
    ]);
  } else {
    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_RECEIVED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          review: existing?.review ?? null,
          judgedAt: null,
          accepted: false,
        },
        update: {
          judgedAt: null,
          accepted: false,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

export async function setSubJudgeSelected(
  bookId: string,
  shortlisted: boolean,
  options: SubJudgeActorOptions
) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId, competitionId);
  await assertNotSubmitted(judgeProfileId, competitionId);

  if (book.status === "SUBMITTED") {
    throw new Error("Mark the book as received before shortlisting.");
  }

  const existing = await prisma.judgement.findUnique({
    where: {
      bookId_judgeId: { bookId, judgeId: userId },
    },
  });

  if (shortlisted) {
    const selectedCount = await prisma.book.count({
      where: {
        id: { not: bookId },
        status: "SUB_ACCEPTED",
        ...assignedBookWhere(judgeProfileId, competitionId),
      },
    });

    if (selectedCount >= (await getBooksPerSelection(competitionId))) {
      throw new Error("Your shortlist is full — remove one to add another.");
    }

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_ACCEPTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          review: existing?.review ?? null,
          judgedAt: null,
          accepted: true,
        },
        update: {
          accepted: true,
          judgedAt: null,
        },
      }),
    ]);
  } else {
    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_RECEIVED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          review: existing?.review ?? null,
          judgedAt: null,
          accepted: false,
        },
        update: {
          accepted: false,
          judgedAt: null,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

export async function submitJudgeSelection(options: SubJudgeActorOptions) {
  const { userId, judgeProfileId, competitionId } = await requireSubJudge(options);
  const competition = await getCompetitionOrThrow(competitionId);
  await assertNotSubmitted(judgeProfileId, competitionId);

  const assignedBooks = await prisma.book.findMany({
    where: assignedBookWhere(judgeProfileId, competitionId),
    select: {
      id: true,
      status: true,
      judgements: {
        where: { judgeId: userId },
        select: {
          review: true,
          judgedAt: true,
        },
        take: 1,
      },
    },
  });

  const shortlistTarget = Math.min(
    await getBooksPerSelection(competitionId),
    assignedBooks.length
  );
  if (shortlistTarget === 0) {
    throw new Error("You have no books assigned to shortlist.");
  }

  const selected = assignedBooks.filter(
    (book) => book.status === "SUB_ACCEPTED"
  );

  if (selected.length !== shortlistTarget) {
    throw new Error(
      `Select exactly ${shortlistTarget} book${shortlistTarget === 1 ? "" : "s"} before submitting.`
    );
  }

  const selectedIdSet = new Set(selected.map((book) => book.id));
  const rejectIds = assignedBooks
    .filter(
      (book) =>
        book.status === "SUBMITTED" || book.status === "SUB_RECEIVED"
    )
    .map((book) => book.id);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.selection.create({
        data: {
          judgeId: judgeProfileId,
          competitionId,
          status: "SELECTED",
          reference: buildSelectionReference("FJ", userId, competition.startDate),
        },
      });

      if (rejectIds.length > 0) {
        await tx.book.updateMany({
          where: { id: { in: rejectIds } },
          data: { status: "SUB_REJECTED" },
        });
      }

      const judgedAt = new Date();
      await Promise.all(
        assignedBooks.map((book) => {
          const isSelected = selectedIdSet.has(book.id);
          const existing = book.judgements[0];
          const existingReview = existing?.review ?? null;
          const alreadyJudged = Boolean(existing?.judgedAt);

          return tx.judgement.upsert({
            where: {
              bookId_judgeId: { bookId: book.id, judgeId: userId },
            },
            create: {
              bookId: book.id,
              judgeId: userId,
              review: existingReview,
              accepted: isSelected,
              judgedAt,
            },
            update: {
              accepted: isSelected,
              ...(alreadyJudged ? {} : { judgedAt }),
            },
          });
        })
      );
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new Error(SUBMITTED_MESSAGE);
    }
    throw error;
  }

  revalidatePath("/dashboard");
}

export async function markSubJudgeShortlistPosted(options: SubJudgeActorOptions) {
  const { judgeProfileId, competitionId } = await requireSubJudge(options);

  const { count } = await prisma.selection.updateMany({
    where: { judgeId: judgeProfileId, competitionId, status: "SELECTED" },
    data: { status: "POSTED" },
  });

  if (count === 0) {
    const alreadyPosted = await prisma.selection.findFirst({
      where: { judgeId: judgeProfileId, competitionId, status: "POSTED" },
      select: { id: true },
    });
    if (!alreadyPosted) {
      throw new Error("Submit your selection before marking books as posted.");
    }
  }

  revalidatePath("/dashboard");
}
