"use server";

import { revalidatePath } from "next/cache";
import type { BookStatus } from "@prisma/client";

import { auth } from "@/auth";
import { getBooksPerSelection } from "@/lib/judgeAssignment";
import { prisma } from "@/lib/prisma";

async function requireSubJudge() {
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

  if (!user || user.role !== "SUBJUDGE" || !user.judgeProfile) {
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
    status === "SUB_SENT" ||
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "PRIZEWINNER"
  ) {
    throw new Error("Your shortlist has already been submitted.");
  }
}

export async function saveSubJudgeReview(bookId: string, feedback: string) {
  const { userId, judgeProfileId } = await requireSubJudge();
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
      feedback: trimmed || null,
    },
    update: {
      feedback: trimmed || null,
    },
  });

  revalidatePath("/dashboard");
}

export async function setSubJudgeReceived(
  bookId: string,
  received: boolean
) {
  const { userId, judgeProfileId } = await requireSubJudge();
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

export async function setSubJudgePassed(bookId: string, passed: boolean) {
  const { userId, judgeProfileId } = await requireSubJudge();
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
          feedback: existing?.feedback ?? null,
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
          feedback: existing?.feedback ?? null,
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

export async function setSubJudgeShortlisted(
  bookId: string,
  shortlisted: boolean
) {
  const { userId, judgeProfileId } = await requireSubJudge();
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
          feedback: existing?.feedback ?? null,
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
          feedback: existing?.feedback ?? null,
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

export async function submitSubJudgeShortlist() {
  const { userId, judgeProfileId } = await requireSubJudge();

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
          feedback: true,
        },
        take: 1,
      },
    },
  });

  if (assignedBooks.some((book) => book.status === "SUB_SENT")) {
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

  await prisma.$transaction([
    prisma.book.updateMany({
      where: { id: { in: selectedIds } },
      data: { status: "SUB_SENT" },
    }),
    prisma.judgement.updateMany({
      where: {
        judgeId: userId,
        bookId: { in: selectedIds },
      },
      data: {
        selected: true,
        judgedAt: new Date(),
      },
    }),
  ]);

  revalidatePath("/dashboard");
}
