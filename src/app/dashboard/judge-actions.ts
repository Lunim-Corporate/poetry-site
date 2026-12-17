"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

async function requireMainJudgeActor() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    throw new Error("You must be signed in.");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });

  if (!user || (user.role !== "JUDGE" && user.role !== "ADMIN")) {
    throw new Error("Only the main judge can update these entries.");
  }

  let mainJudgeUserId = user.id;

  if (user.role === "ADMIN") {
    const headJudge = await prisma.user.findFirst({
      where: { role: "JUDGE" },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    if (headJudge) {
      mainJudgeUserId = headJudge.id;
    }
  }

  return { actorUserId: user.id, mainJudgeUserId };
}

async function findSelectionContext(bookId: string) {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: {
      id: true,
      status: true,
      judgements: {
        where: { selectionId: { not: null } },
        select: {
          id: true,
          judgeId: true,
          selectionId: true,
          selection: {
            select: { id: true, status: true },
          },
        },
        take: 1,
      },
    },
  });

  if (!book) {
    return null;
  }

  const selectionLink = book.judgements[0];
  if (!selectionLink?.selectionId || !selectionLink.selection) {
    return null;
  }

  return {
    book,
    selection: selectionLink.selection,
  };
}

async function getSelectionContext(bookId: string) {
  const context = await findSelectionContext(bookId);
  if (!context) {
    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });
    if (!book) {
      throw new Error("Book not found.");
    }
    throw new Error("This book is not part of a filter-judge selection.");
  }
  return context;
}

function isMainJudgeReceivedStatus(
  status: string
): status is "MAIN_RECEIVED" | "MAIN_REJECTED" | "PRIZEWINNER" {
  return (
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "PRIZEWINNER"
  );
}

async function getMainJudgeJudgement(bookId: string, mainJudgeUserId: string) {
  return prisma.judgement.findUnique({
    where: {
      bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
    },
    select: {
      id: true,
      prizeId: true,
      mainReview: true,
      selectionId: true,
    },
  });
}

export async function setMainJudgeReceived(bookId: string, received: boolean) {
  const { mainJudgeUserId } = await requireMainJudgeActor();
  const { book, selection } = await getSelectionContext(bookId);

  if (received) {
    if (
      book.status !== "SUB_FORWARDED" &&
      book.status !== "SUB_POSTED" &&
      book.status !== "MAIN_REJECTED" &&
      book.status !== "PRIZEWINNER" &&
      book.status !== "MAIN_RECEIVED"
    ) {
      throw new Error("Only selection books can be marked as received.");
    }

    if (book.status === "MAIN_RECEIVED") {
      return;
    }

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "MAIN_RECEIVED" },
    });
  } else {
    if (
      book.status !== "MAIN_RECEIVED" &&
      book.status !== "MAIN_REJECTED" &&
      book.status !== "PRIZEWINNER"
    ) {
      return;
    }

    const nextStatus =
      selection.status === "POSTED" ? "SUB_POSTED" : "SUB_FORWARDED";

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: nextStatus },
      }),
      prisma.judgement.updateMany({
        where: {
          bookId,
          judgeId: mainJudgeUserId,
        },
        data: { prizeId: null },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

export async function setMainJudgeRejected(
  bookId: string,
  rejected: boolean
) {
  const { mainJudgeUserId } = await requireMainJudgeActor();
  const { book, selection } = await getSelectionContext(bookId);

  if (
    book.status !== "MAIN_RECEIVED" &&
    book.status !== "MAIN_REJECTED" &&
    book.status !== "PRIZEWINNER"
  ) {
    throw new Error("Mark the book as received before rejecting it.");
  }

  if (rejected) {
    if (book.status === "MAIN_REJECTED") {
      return;
    }

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "MAIN_REJECTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
        },
        create: {
          bookId,
          judgeId: mainJudgeUserId,
          selectionId: selection.id,
          selected: false,
        },
        update: {
          selected: false,
          selectionId: selection.id,
        },
      }),
    ]);
  } else {
    if (book.status !== "MAIN_REJECTED") {
      return;
    }

    const mainJudgement = await getMainJudgeJudgement(bookId, mainJudgeUserId);
    const hasPrize = Boolean(mainJudgement?.prizeId);
    const nextStatus = hasPrize ? "PRIZEWINNER" : "MAIN_RECEIVED";

    if (hasPrize) {
      await prisma.$transaction([
        prisma.book.update({
          where: { id: bookId },
          data: { status: nextStatus },
        }),
        prisma.judgement.upsert({
          where: {
            bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
          },
          create: {
            bookId,
            judgeId: mainJudgeUserId,
            selectionId: selection.id,
            prizeId: mainJudgement?.prizeId,
            selected: true,
          },
          update: {
            selected: true,
            selectionId: selection.id,
          },
        }),
      ]);
    } else {
      await prisma.book.update({
        where: { id: bookId },
        data: { status: nextStatus },
      });
    }
  }

  revalidatePath("/dashboard");
}

export async function setMainJudgePrize(
  bookId: string,
  prizeId: string | null
) {
  const { mainJudgeUserId } = await requireMainJudgeActor();
  const { book, selection } = await getSelectionContext(bookId);

  if (
    book.status !== "MAIN_RECEIVED" &&
    book.status !== "MAIN_REJECTED" &&
    book.status !== "PRIZEWINNER"
  ) {
    throw new Error("Mark the book as received before setting a prize.");
  }

  if (prizeId) {
    if (book.status === "MAIN_REJECTED") {
      throw new Error("Cannot assign a prize to a rejected book.");
    }

    const prize = await prisma.prize.findUnique({
      where: { id: prizeId },
      select: { id: true },
    });
    if (!prize) {
      throw new Error("Prize not found.");
    }

    await prisma.$transaction([
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: {
            bookId,
            judgeId: mainJudgeUserId,
          },
        },
        create: {
          bookId,
          judgeId: mainJudgeUserId,
          selectionId: selection.id,
          prizeId,
          selected: true,
        },
        update: {
          prizeId,
          selected: true,
          selectionId: selection.id,
        },
      }),
      // Clear prize if it was previously written onto the filter-judge judgement.
      prisma.judgement.updateMany({
        where: {
          bookId,
          judgeId: { not: mainJudgeUserId },
          prizeId: { not: null },
        },
        data: { prizeId: null },
      }),
      prisma.book.update({
        where: { id: bookId },
        data: { status: "PRIZEWINNER" },
      }),
    ]);
  } else {
    const nextStatus =
      book.status === "MAIN_REJECTED" ? "MAIN_REJECTED" : "MAIN_RECEIVED";
    await prisma.$transaction([
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: {
            bookId,
            judgeId: mainJudgeUserId,
          },
        },
        create: {
          bookId,
          judgeId: mainJudgeUserId,
          selectionId: selection.id,
          prizeId: null,
          selected: false,
        },
        update: {
          prizeId: null,
          selected: false,
          selectionId: selection.id,
        },
      }),
      prisma.book.update({
        where: { id: bookId },
        data: { status: nextStatus },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

/** Bulk reset → not received. Skips books already reset or not in a selection. */
export async function bulkMainJudgeReset(bookIds: string[]) {
  const { mainJudgeUserId } = await requireMainJudgeActor();
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId);
    if (!context) continue;
    const { book, selection } = context;
    if (!isMainJudgeReceivedStatus(book.status)) continue;

    const nextStatus =
      selection.status === "POSTED" ? "SUB_POSTED" : "SUB_FORWARDED";

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: nextStatus },
      }),
      prisma.judgement.updateMany({
        where: {
          bookId,
          judgeId: mainJudgeUserId,
        },
        data: { prizeId: null },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

/** Bulk mark received. Skips books already received or not in a selection. */
export async function bulkMainJudgeMarkReceived(bookIds: string[]) {
  await requireMainJudgeActor();
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId);
    if (!context) continue;
    const { book } = context;

    if (
      book.status !== "SUB_FORWARDED" &&
      book.status !== "SUB_POSTED" &&
      book.status !== "MAIN_REJECTED" &&
      book.status !== "PRIZEWINNER" &&
      book.status !== "MAIN_RECEIVED"
    ) {
      continue;
    }

    if (book.status === "MAIN_RECEIVED") continue;

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "MAIN_RECEIVED" },
    });
  }

  revalidatePath("/dashboard");
}

/** Bulk reject. Skips already rejected or not in a selection. Forces receive first if needed. */
export async function bulkMainJudgeReject(bookIds: string[]) {
  const { mainJudgeUserId } = await requireMainJudgeActor();
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId);
    if (!context) continue;
    const { book, selection } = context;
    if (book.status === "MAIN_REJECTED") continue;

    if (
      book.status !== "SUB_FORWARDED" &&
      book.status !== "SUB_POSTED" &&
      book.status !== "MAIN_RECEIVED" &&
      book.status !== "PRIZEWINNER"
    ) {
      continue;
    }

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "MAIN_REJECTED" },
      }),
      prisma.judgement.upsert({
        where: {
          bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
        },
        create: {
          bookId,
          judgeId: mainJudgeUserId,
          selectionId: selection.id,
          selected: false,
          prizeId: null,
        },
        update: {
          selected: false,
          selectionId: selection.id,
          prizeId: null,
        },
      }),
    ]);
  }

  revalidatePath("/dashboard");
}

/**
 * Bulk prize assign/clear. Skips books not in a selection or when quantity is full.
 * Forces receive when needed; clearing rejection when awarding a prize to a rejected book.
 */
export async function bulkMainJudgePrize(
  bookIds: string[],
  prizeId: string | null
) {
  const { mainJudgeUserId } = await requireMainJudgeActor();
  const uniqueIds = [...new Set(bookIds)];

  let prizeQuantity: number | null = null;
  if (prizeId) {
    const prize = await prisma.prize.findUnique({
      where: { id: prizeId },
      select: { id: true, quantity: true },
    });
    if (!prize) return;
    prizeQuantity = prize.quantity;
  }

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId);
    if (!context) continue;
    const { book, selection } = context;

    if (
      book.status !== "SUB_FORWARDED" &&
      book.status !== "SUB_POSTED" &&
      book.status !== "MAIN_RECEIVED" &&
      book.status !== "MAIN_REJECTED" &&
      book.status !== "PRIZEWINNER"
    ) {
      continue;
    }

    if (prizeId) {
      const existing = await getMainJudgeJudgement(bookId, mainJudgeUserId);
      if (existing?.prizeId === prizeId && book.status === "PRIZEWINNER") {
        continue;
      }

      const awarded = await prisma.judgement.count({
        where: {
          prizeId,
          judgeId: mainJudgeUserId,
          bookId: { not: bookId },
        },
      });
      if (prizeQuantity !== null && awarded >= prizeQuantity) continue;

      // Awarding a prize clears rejection (MAIN_REJECTED → PRIZEWINNER + selected).
      await prisma.$transaction([
        prisma.book.update({
          where: { id: bookId },
          data: { status: "PRIZEWINNER" },
        }),
        prisma.judgement.upsert({
          where: {
            bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
          },
          create: {
            bookId,
            judgeId: mainJudgeUserId,
            selectionId: selection.id,
            prizeId,
            selected: true,
          },
          update: {
            prizeId,
            selected: true,
            selectionId: selection.id,
          },
        }),
        prisma.judgement.updateMany({
          where: {
            bookId,
            judgeId: { not: mainJudgeUserId },
            prizeId: { not: null },
          },
          data: { prizeId: null },
        }),
      ]);
    } else {
      if (!isMainJudgeReceivedStatus(book.status)) continue;
      const existing = await getMainJudgeJudgement(bookId, mainJudgeUserId);
      if (!existing?.prizeId && book.status !== "PRIZEWINNER") continue;

      await prisma.$transaction([
        prisma.judgement.upsert({
          where: {
            bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
          },
          create: {
            bookId,
            judgeId: mainJudgeUserId,
            selectionId: selection.id,
            prizeId: null,
            selected: false,
          },
          update: {
            prizeId: null,
            selected: false,
            selectionId: selection.id,
          },
        }),
        prisma.book.update({
          where: { id: bookId },
          data: {
            status:
              book.status === "MAIN_REJECTED"
                ? "MAIN_REJECTED"
                : "MAIN_RECEIVED",
          },
        }),
      ]);
    }
  }

  revalidatePath("/dashboard");
}

export async function saveMainJudgeReview(bookId: string, feedback: string) {
  const { mainJudgeUserId } = await requireMainJudgeActor();
  const { book, selection } = await getSelectionContext(bookId);

  if (
    book.status !== "MAIN_RECEIVED" &&
    book.status !== "MAIN_REJECTED" &&
    book.status !== "PRIZEWINNER"
  ) {
    throw new Error("Mark the book as received before writing a review.");
  }

  const trimmed = feedback.trim();

  await prisma.judgement.upsert({
    where: {
      bookId_judgeId: {
        bookId,
        judgeId: mainJudgeUserId,
      },
    },
    create: {
      bookId,
      judgeId: mainJudgeUserId,
      selectionId: selection.id,
      mainReview: trimmed || null,
    },
    update: {
      mainReview: trimmed || null,
      selectionId: selection.id,
    },
  });

  revalidatePath("/dashboard");
}
