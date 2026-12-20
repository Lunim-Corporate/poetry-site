"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";

import { auth } from "@/auth";
import {
  buildSelectionReference,
  getCompetitionOrThrow,
} from "@/lib/judgingCompetition";
import {
  countAwardsByPrizeId,
  countFinalisePlacements,
  isPrizeAtCapacity,
  totalPlacementSlots,
  type PrizeCapacityRef,
} from "@/lib/prizeCapacity";
import { prisma } from "@/lib/prisma";

/** Statuses of books in a filter judge's shortlist (once their Selection exists). */
const SHORTLISTED_STATUSES = [
  "SUB_ACCEPTED",
  "MAIN_RECEIVED",
  "MAIN_REJECTED",
  "MAIN_ACCEPTED",
] as const;

type ShortlistedStatus = (typeof SHORTLISTED_STATUSES)[number];

function isShortlistedStatus(status: string): status is ShortlistedStatus {
  return (SHORTLISTED_STATUSES as readonly string[]).includes(status);
}

async function loadPrizeCapacityContext(
  mainJudgeUserId: string,
  competitionId: string
) {
  const [prizes, judgements] = await Promise.all([
    prisma.prize.findMany({
      select: { id: true, quantity: true, parentPrizeId: true },
    }),
    prisma.judgement.findMany({
      where: {
        judgeId: mainJudgeUserId,
        prizeId: { not: null },
        book: { submission: { competitionId } },
      },
      select: { prizeId: true },
    }),
  ]);

  return {
    prizes: prizes as PrizeCapacityRef[],
    awarded: countAwardsByPrizeId(judgements.map((j) => j.prizeId)),
  };
}

async function requireMainJudgeActor(competitionId: string) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    throw new Error("You must be signed in.");
  }

  if (!competitionId) {
    throw new Error("Choose a competition before making changes.");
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

  return {
    actorUserId: user.id,
    mainJudgeUserId,
    isAdmin: user.role === "ADMIN",
  };
}

async function getMainJudgeProfileId(mainJudgeUserId: string) {
  const profile = await prisma.judgeProfile.findUnique({
    where: { userId: mainJudgeUserId },
    select: { id: true },
  });
  if (!profile) {
    throw new Error("Main judge profile not found.");
  }
  return profile.id;
}

async function assertPlacementsNotFinalised(
  mainJudgeUserId: string,
  competitionId: string,
  isAdmin = false
) {
  // Admin is not the head judge — finalisation does not lock their edits.
  if (isAdmin) return;

  const profileId = await getMainJudgeProfileId(mainJudgeUserId);
  const finalised = await prisma.selection.findUnique({
    where: { judgeId_competitionId: { judgeId: profileId, competitionId } },
    select: { id: true },
  });
  if (finalised) {
    throw new Error("Placements have already been finalised.");
  }
}

/**
 * The filter-judge Selection a book was submitted in, for the given competition.
 * Null when the book is in another competition, isn't shortlisted, or its
 * filter judge hasn't submitted yet.
 */
async function findSelectionContext(bookId: string, competitionId: string) {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: {
      id: true,
      status: true,
      submission: {
        select: { competitionId: true, assignedJudgeId: true },
      },
    },
  });

  if (
    !book ||
    book.submission.competitionId !== competitionId ||
    !book.submission.assignedJudgeId ||
    !isShortlistedStatus(book.status)
  ) {
    return null;
  }

  const selection = await prisma.selection.findUnique({
    where: {
      judgeId_competitionId: {
        judgeId: book.submission.assignedJudgeId,
        competitionId,
      },
    },
    select: { id: true, status: true },
  });

  if (!selection) {
    return null;
  }

  return {
    book: { id: book.id, status: book.status },
    selection,
  };
}

async function getSelectionContext(bookId: string, competitionId: string) {
  const context = await findSelectionContext(bookId, competitionId);
  if (!context) {
    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { submission: { select: { competitionId: true } } },
    });
    if (!book) {
      throw new Error("Book not found.");
    }
    if (book.submission.competitionId !== competitionId) {
      throw new Error("This book isn't in the competition being judged.");
    }
    throw new Error("This book is not part of a filter-judge selection.");
  }
  return context;
}

function isMainJudgeReceivedStatus(
  status: string
): status is "MAIN_RECEIVED" | "MAIN_REJECTED" | "MAIN_ACCEPTED" {
  return (
    status === "MAIN_RECEIVED" ||
    status === "MAIN_REJECTED" ||
    status === "MAIN_ACCEPTED"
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
    },
  });
}

export async function setMainJudgeReceived(
  bookId: string,
  received: boolean,
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const { book } = await getSelectionContext(bookId, competitionId);

  if (received) {
    if (book.status === "MAIN_RECEIVED") {
      return;
    }

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "MAIN_RECEIVED" },
    });
  } else {
    if (!isMainJudgeReceivedStatus(book.status)) {
      return;
    }

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_ACCEPTED" },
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
  rejected: boolean,
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const { book } = await getSelectionContext(bookId, competitionId);

  if (!isMainJudgeReceivedStatus(book.status)) {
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
          accepted: false,
        },
        update: {
          accepted: false,
        },
      }),
    ]);
  } else {
    if (book.status !== "MAIN_REJECTED") {
      return;
    }

    const mainJudgement = await getMainJudgeJudgement(bookId, mainJudgeUserId);
    const hasPrize = Boolean(mainJudgement?.prizeId);
    const nextStatus = hasPrize ? "MAIN_ACCEPTED" : "MAIN_RECEIVED";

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
            prizeId: mainJudgement?.prizeId,
            accepted: true,
          },
          update: {
            accepted: true,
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
  prizeId: string | null,
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const { book } = await getSelectionContext(bookId, competitionId);

  if (!isMainJudgeReceivedStatus(book.status)) {
    throw new Error("Mark the book as received before setting a prize.");
  }

  if (prizeId) {
    if (book.status === "MAIN_REJECTED") {
      throw new Error("Cannot assign a prize to a rejected book.");
    }

    const prize = await prisma.prize.findUnique({
      where: { id: prizeId },
      select: { id: true, quantity: true, parentPrizeId: true },
    });
    if (!prize) {
      throw new Error("Prize not found.");
    }

    const existing = await getMainJudgeJudgement(bookId, mainJudgeUserId);
    if (existing?.prizeId !== prizeId) {
      const { prizes, awarded } = await loadPrizeCapacityContext(
        mainJudgeUserId,
        competitionId
      );
      if (
        isPrizeAtCapacity(prize, prizes, awarded, {
          ignorePrizeId: existing?.prizeId ?? null,
        })
      ) {
        throw new Error("That prize has no remaining places.");
      }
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
          prizeId,
          accepted: true,
        },
        update: {
          prizeId,
          accepted: true,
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
        data: { status: "MAIN_ACCEPTED" },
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
          prizeId: null,
          accepted: false,
        },
        update: {
          prizeId: null,
          accepted: false,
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
export async function bulkMainJudgeReset(bookIds: string[], competitionId: string) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId, competitionId);
    if (!context) continue;
    const { book } = context;
    if (!isMainJudgeReceivedStatus(book.status)) continue;

    await prisma.$transaction([
      prisma.book.update({
        where: { id: bookId },
        data: { status: "SUB_ACCEPTED" },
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
export async function bulkMainJudgeMarkReceived(
  bookIds: string[],
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId, competitionId);
    if (!context) continue;
    const { book } = context;

    if (book.status === "MAIN_RECEIVED") continue;

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "MAIN_RECEIVED" },
    });
  }

  revalidatePath("/dashboard");
}

/** Bulk reject. Skips already rejected or not in a selection. Forces receive first if needed. */
export async function bulkMainJudgeReject(bookIds: string[], competitionId: string) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const uniqueIds = [...new Set(bookIds)];

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId, competitionId);
    if (!context) continue;
    const { book } = context;
    if (book.status === "MAIN_REJECTED") continue;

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
          accepted: false,
          prizeId: null,
        },
        update: {
          accepted: false,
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
  prizeId: string | null,
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const uniqueIds = [...new Set(bookIds)];

  let targetPrize: PrizeCapacityRef | null = null;
  let capacity:
    | Awaited<ReturnType<typeof loadPrizeCapacityContext>>
    | null = null;
  if (prizeId) {
    const prize = await prisma.prize.findUnique({
      where: { id: prizeId },
      select: { id: true, quantity: true, parentPrizeId: true },
    });
    if (!prize) return;
    targetPrize = prize;
    capacity = await loadPrizeCapacityContext(mainJudgeUserId, competitionId);
  }

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId, competitionId);
    if (!context) continue;
    const { book } = context;

    if (prizeId && targetPrize && capacity) {
      const existing = await getMainJudgeJudgement(bookId, mainJudgeUserId);
      if (existing?.prizeId === prizeId && book.status === "MAIN_ACCEPTED") {
        continue;
      }

      if (
        isPrizeAtCapacity(targetPrize, capacity.prizes, capacity.awarded, {
          ignorePrizeId: existing?.prizeId ?? null,
        })
      ) {
        continue;
      }

      // Awarding a prize clears rejection (MAIN_REJECTED → MAIN_ACCEPTED + accepted).
      await prisma.$transaction([
        prisma.book.update({
          where: { id: bookId },
          data: { status: "MAIN_ACCEPTED" },
        }),
        prisma.judgement.upsert({
          where: {
            bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
          },
          create: {
            bookId,
            judgeId: mainJudgeUserId,
            prizeId,
            accepted: true,
          },
          update: {
            prizeId,
            accepted: true,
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

      if (existing?.prizeId) {
        const prev = capacity.awarded.get(existing.prizeId) ?? 0;
        if (prev <= 1) capacity.awarded.delete(existing.prizeId);
        else capacity.awarded.set(existing.prizeId, prev - 1);
      }
      capacity.awarded.set(
        prizeId,
        (capacity.awarded.get(prizeId) ?? 0) + 1
      );
    } else {
      if (!isMainJudgeReceivedStatus(book.status)) continue;
      const existing = await getMainJudgeJudgement(bookId, mainJudgeUserId);
      if (!existing?.prizeId && book.status !== "MAIN_ACCEPTED") continue;

      await prisma.$transaction([
        prisma.judgement.upsert({
          where: {
            bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
          },
          create: {
            bookId,
            judgeId: mainJudgeUserId,
            prizeId: null,
            accepted: false,
          },
          update: {
            prizeId: null,
            accepted: false,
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

export async function saveMainJudgeReview(
  bookId: string,
  feedback: string,
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId, isAdmin);
  const { book } = await getSelectionContext(bookId, competitionId);

  if (!isMainJudgeReceivedStatus(book.status)) {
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
      mainReview: trimmed || null,
    },
    update: {
      mainReview: trimmed || null,
    },
  });

  revalidatePath("/dashboard");
}

export async function finaliseMainJudgePlacements(competitionId: string) {
  const { mainJudgeUserId } = await requireMainJudgeActor(competitionId);
  const profileId = await getMainJudgeProfileId(mainJudgeUserId);
  const competition = await getCompetitionOrThrow(competitionId);
  await assertPlacementsNotFinalised(mainJudgeUserId, competitionId);

  const prizes = await prisma.prize.findMany({
    select: { id: true, quantity: true, parentPrizeId: true },
  });
  const totalPlacements = totalPlacementSlots(prizes);
  if (totalPlacements === 0) {
    throw new Error("No placements are configured.");
  }

  const prizeJudgements = await prisma.judgement.findMany({
    where: {
      judgeId: mainJudgeUserId,
      prizeId: { not: null },
      book: { submission: { competitionId } },
    },
    select: { bookId: true, prizeId: true },
  });

  const awardedCount = countFinalisePlacements(
    prizeJudgements.map((judgement) => judgement.prizeId),
    prizes
  );
  if (awardedCount !== totalPlacements) {
    throw new Error(
      `Award exactly ${totalPlacements} placement${
        totalPlacements === 1 ? "" : "s"
      } before finalising.`
    );
  }

  const scopedBooks = await prisma.book.findMany({
    where: {
      status: { in: [...SHORTLISTED_STATUSES] },
      submission: {
        competitionId,
        assignedJudge: { selections: { some: { competitionId } } },
      },
    },
    select: { id: true },
  });

  const prizeBookIds = prizeJudgements.map((judgement) => judgement.bookId);
  const prizeBookIdSet = new Set(prizeBookIds);
  const rejectIds = scopedBooks
    .filter((book) => !prizeBookIdSet.has(book.id))
    .map((book) => book.id);

  const judgedAt = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.selection.create({
        data: {
          judgeId: profileId,
          competitionId,
          status: "SELECTED",
          reference: buildSelectionReference(
            "MJ",
            mainJudgeUserId,
            competition.startDate
          ),
        },
      });

      if (prizeBookIds.length > 0) {
        await tx.book.updateMany({
          where: { id: { in: prizeBookIds } },
          data: { status: "MAIN_ACCEPTED" },
        });
      }

      if (rejectIds.length > 0) {
        await tx.book.updateMany({
          where: { id: { in: rejectIds } },
          data: { status: "MAIN_REJECTED" },
        });
      }

      await Promise.all(
        prizeJudgements.map((judgement) =>
          tx.judgement.update({
            where: {
              bookId_judgeId: {
                bookId: judgement.bookId,
                judgeId: mainJudgeUserId,
              },
            },
            data: {
              accepted: true,
              judgedAt,
            },
          })
        )
      );

      await Promise.all(
        rejectIds.map((bookId) =>
          tx.judgement.upsert({
            where: {
              bookId_judgeId: { bookId, judgeId: mainJudgeUserId },
            },
            create: {
              bookId,
              judgeId: mainJudgeUserId,
              accepted: false,
              judgedAt,
            },
            update: {
              accepted: false,
              judgedAt,
            },
          })
        )
      );
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new Error("Placements have already been finalised.");
    }
    throw error;
  }

  revalidatePath("/dashboard");
}
