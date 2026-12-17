"use server";

import { revalidatePath } from "next/cache";
import type { BookStatus } from "@prisma/client";

import { auth } from "@/auth";
import { getBooksPerSelection } from "@/lib/judgeAssignment";
import { prisma } from "@/lib/prisma";

type SubJudgeActorOptions = {
  /** When the caller is ADMIN, act as this filter-judge user. */
  asJudgeUserId?: string;
};

async function requireSubJudge(options?: SubJudgeActorOptions) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    throw new Error("You must be signed in.");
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
    const asJudgeUserId = options?.asJudgeUserId;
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
    };
  }

  if (user.role !== "SUBJUDGE" || !user.judgeProfile) {
    throw new Error("Only filter judges can update these entries.");
  }

  return {
    userId: user.id,
    judgeProfileId: user.judgeProfile.id,
  };
}

async function assertBookAssignedToJudge(
  bookId: string,
  judgeProfileId: string
) {
  const book = await prisma.book.findFirst({
    where: {
      id: bookId,
      submission: { assignedJudgeId: judgeProfileId },
    },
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

function assertEditable(status: BookStatus) {
  if (
    status === "SUB_FORWARDED" ||
    status === "SUB_POSTED" ||
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "PRIZEWINNER"
  ) {
    throw new Error("Your shortlist has already been submitted.");
  }
}

export async function saveSubJudgeReview(
  bookId: string,
  feedback: string,
  options?: SubJudgeActorOptions
) {
  const { userId, judgeProfileId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId);
  assertEditable(book.status);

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
      subReview: trimmed || null,
    },
    update: {
      subReview: trimmed || null,
    },
  });

  revalidatePath("/dashboard");
}

function isEditableStatus(status: BookStatus): boolean {
  return !(
    status === "SUB_FORWARDED" ||
    status === "SUB_POSTED" ||
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "PRIZEWINNER"
  );
}

export async function setSubJudgeReceived(
  bookId: string,
  received: boolean,
  options?: SubJudgeActorOptions
) {
  const { userId, judgeProfileId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId);
  assertEditable(book.status);

  if (received) {
    if (book.status !== "SUBMITTED") {
      return;
    }

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "SUB_RECEIVED" },
    });
  } else {
    if (
      book.status !== "SUB_RECEIVED" &&
      book.status !== "SUB_REJECTED" &&
      book.status !== "SUB_SELECTED"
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
          selected: false,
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
  options?: SubJudgeActorOptions
) {
  const { userId, judgeProfileId } = await requireSubJudge(options);
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const book = await prisma.book.findFirst({
      where: {
        id: bookId,
        submission: { assignedJudgeId: judgeProfileId },
      },
      select: { id: true, status: true },
    });
    if (!book || !isEditableStatus(book.status)) continue;
    if (book.status === "SUBMITTED") continue;
    if (
      book.status !== "SUB_RECEIVED" &&
      book.status !== "SUB_REJECTED" &&
      book.status !== "SUB_SELECTED"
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
          selected: false,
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
  options?: SubJudgeActorOptions
) {
  const { judgeProfileId } = await requireSubJudge(options);
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const book = await prisma.book.findFirst({
      where: {
        id: bookId,
        submission: { assignedJudgeId: judgeProfileId },
      },
      select: { id: true, status: true },
    });
    if (!book || !isEditableStatus(book.status)) continue;
    if (book.status !== "SUBMITTED") continue;

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "SUB_RECEIVED" },
    });
  }

  revalidatePath("/dashboard");
}

/** Bulk reject → SUB_REJECTED. Skips already rejected or locked. Never throws per-book. */
export async function bulkSubJudgeReject(
  bookIds: string[],
  options?: SubJudgeActorOptions
) {
  const { userId, judgeProfileId } = await requireSubJudge(options);
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const book = await prisma.book.findFirst({
      where: {
        id: bookId,
        submission: { assignedJudgeId: judgeProfileId },
      },
      select: { id: true, status: true },
    });
    if (!book || !isEditableStatus(book.status)) continue;
    if (book.status === "SUB_REJECTED") continue;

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
          subReview: existing?.subReview ?? null,
          judgedAt: new Date(),
          selected: false,
        },
        update: {
          judgedAt: new Date(),
          selected: false,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

/** Bulk select → SUB_SELECTED. Skips already selected, full shortlist, or locked. Never throws per-book. */
export async function bulkSubJudgeSelect(
  bookIds: string[],
  options?: SubJudgeActorOptions
) {
  const { userId, judgeProfileId } = await requireSubJudge(options);
  const uniqueIds = [...new Set(bookIds)];
  const capacity = getBooksPerSelection();

  for (const bookId of uniqueIds) {
    const book = await prisma.book.findFirst({
      where: {
        id: bookId,
        submission: { assignedJudgeId: judgeProfileId },
      },
      select: { id: true, status: true },
    });
    if (!book || !isEditableStatus(book.status)) continue;
    if (book.status === "SUB_SELECTED") continue;

    const selectedCount = await prisma.book.count({
      where: {
        id: { not: bookId },
        status: "SUB_SELECTED",
        submission: { assignedJudgeId: judgeProfileId },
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
        data: { status: "SUB_SELECTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          subReview: existing?.subReview ?? null,
          judgedAt: null,
          selected: true,
        },
        update: {
          selected: true,
          judgedAt: null,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

export async function setSubJudgePassed(
  bookId: string,
  passed: boolean,
  options?: SubJudgeActorOptions
) {
  const { userId, judgeProfileId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId);
  assertEditable(book.status);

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
          subReview: existing?.subReview ?? null,
          judgedAt: new Date(),
          selected: false,
        },
        update: {
          judgedAt: new Date(),
          selected: false,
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
          subReview: existing?.subReview ?? null,
          judgedAt: null,
          selected: false,
        },
        update: {
          judgedAt: null,
          selected: false,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

export async function setSubJudgeSelected(
  bookId: string,
  shortlisted: boolean,
  options?: SubJudgeActorOptions
) {
  const { userId, judgeProfileId } = await requireSubJudge(options);
  const book = await assertBookAssignedToJudge(bookId, judgeProfileId);
  assertEditable(book.status);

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
        status: "SUB_SELECTED",
        submission: { assignedJudgeId: judgeProfileId },
      },
    });

    if (selectedCount >= getBooksPerSelection()) {
      throw new Error("Your shortlist is full — remove one to add another.");
    }

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_SELECTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: userId },
        },
        create: {
          bookId,
          judgeId: userId,
          subReview: existing?.subReview ?? null,
          judgedAt: null,
          selected: true,
        },
        update: {
          selected: true,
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
          subReview: existing?.subReview ?? null,
          judgedAt: null,
          selected: false,
        },
        update: {
          selected: false,
          judgedAt: null,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

export async function submitJudgeSelection(options?: SubJudgeActorOptions) {
  const { userId, judgeProfileId } = await requireSubJudge(options);

  const assignedBooks = await prisma.book.findMany({
    where: {
      submission: { assignedJudgeId: judgeProfileId },
    },
    select: {
      id: true,
      status: true,
      judgements: {
        where: { judgeId: userId },
        select: {
          subReview: true,
          judgedAt: true,
        },
        take: 1,
      },
    },
  });

  if (
    assignedBooks.some(
      (book) =>
        book.status === "SUB_FORWARDED" || book.status === "SUB_POSTED"
    )
  ) {
    throw new Error("Your shortlist has already been submitted.");
  }

  const shortlistTarget = Math.min(
    getBooksPerSelection(),
    assignedBooks.length
  );
  if (shortlistTarget === 0) {
    throw new Error("You have no books assigned to shortlist.");
  }

  const selected = assignedBooks.filter(
    (book) => book.status === "SUB_SELECTED"
  );

  if (selected.length !== shortlistTarget) {
    throw new Error(
      `Select exactly ${shortlistTarget} book${shortlistTarget === 1 ? "" : "s"} before submitting.`
    );
  }

  const selectedIds = selected.map((book) => book.id);
  const selectedIdSet = new Set(selectedIds);
  const rejectIds = assignedBooks
    .filter(
      (book) =>
        book.status === "SUBMITTED" || book.status === "SUB_RECEIVED"
    )
    .map((book) => book.id);

  await prisma.$transaction(async (tx) => {
    const selection = await tx.selection.create({
      data: {
        judgeId: judgeProfileId,
        status: "FORWARDED",
        reference: buildSelectionReference(userId),
      },
    });

    await tx.book.updateMany({
      where: { id: { in: selectedIds } },
      data: { status: "SUB_FORWARDED" },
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
        const existingSubReview = existing?.subReview ?? null;
        const alreadyJudged = Boolean(existing?.judgedAt);

        return tx.judgement.upsert({
          where: {
            bookId_judgeId: { bookId: book.id, judgeId: userId },
          },
          create: {
            bookId: book.id,
            judgeId: userId,
            selectionId: isSelected ? selection.id : null,
            subReview: existingSubReview,
            selected: isSelected,
            judgedAt,
          },
          update: {
            selectionId: isSelected ? selection.id : null,
            selected: isSelected,
            ...(alreadyJudged ? {} : { judgedAt }),
          },
        });
      })
    );
  });

  revalidatePath("/dashboard");
}

function buildSelectionReference(userId: string): string {
  return (
    `FJ-${new Date().getUTCFullYear()}-` +
    userId.replace(/-/g, "").slice(0, 8).toUpperCase()
  );
}

export async function markSubJudgeShortlistPosted(
  options?: SubJudgeActorOptions
) {
  const { judgeProfileId } = await requireSubJudge(options);

  const forwarded = await prisma.book.findMany({
    where: {
      status: "SUB_FORWARDED",
      submission: { assignedJudgeId: judgeProfileId },
    },
    select: { id: true },
  });

  if (forwarded.length === 0) {
    const alreadyPosted = await prisma.book.count({
      where: {
        status: "SUB_POSTED",
        submission: { assignedJudgeId: judgeProfileId },
      },
    });
    if (alreadyPosted > 0) {
      return;
    }
    throw new Error("Submit your selection before marking books as posted.");
  }

  await prisma.$transaction([
    prisma.book.updateMany({
      where: { id: { in: forwarded.map((book) => book.id) } },
      data: { status: "SUB_POSTED" },
    }),
    prisma.selection.updateMany({
      where: {
        judgeId: judgeProfileId,
        status: "FORWARDED",
      },
      data: { status: "POSTED" },
    }),
  ]);

  revalidatePath("/dashboard");
}
