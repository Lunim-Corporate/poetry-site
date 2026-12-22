"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { Prisma } from "@prisma/client";

import { auth } from "@/auth";
import {
  buildSelectionReference,
  getCompetitionOrThrow,
} from "@/lib/judgingCompetition";
import {
  markReceivedFilterSelectionsPosted,
  notifySelectionsForwarded,
  notifyStageResults,
} from "@/lib/judgingNotifications";
import {
  headJudgeStageFromStatus,
  STAGE_PRIZE_TYPE,
  stageAllowsPlacement,
  stageLockedMessage,
  type HeadJudgeStage,
  type PrizeTypeValue,
} from "@/lib/headJudgeStage";
import {
  countAwardsByPrizeId,
  isPrizeAtCapacity,
  stagePlacementProgress,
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

type PrizeWithType = PrizeCapacityRef & { prizeType: PrizeTypeValue };

async function loadPrizeCapacityContext(
  mainJudgeUserId: string,
  competitionId: string
) {
  const [prizes, judgements] = await Promise.all([
    prisma.prize.findMany({
      select: { id: true, quantity: true, parentPrizeId: true, prizeType: true },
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
    prizes: prizes as PrizeWithType[],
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

async function getMainJudgeSelection(
  mainJudgeUserId: string,
  competitionId: string
) {
  const profileId = await getMainJudgeProfileId(mainJudgeUserId);
  const selection = await prisma.selection.findUnique({
    where: { judgeId_competitionId: { judgeId: profileId, competitionId } },
    select: { id: true, status: true },
  });
  return {
    profileId,
    selection,
    stage: headJudgeStageFromStatus(selection?.status),
  };
}

/**
 * Throws unless the head judge is in one of `allowed` stages. `bypass` is true
 * when an admin acts after the final stage: the admin isn't the head judge,
 * so finalisation doesn't lock their edits and the stage rules are skipped.
 */
async function requireMainJudgeStage(
  mainJudgeUserId: string,
  competitionId: string,
  isAdmin: boolean,
  allowed: HeadJudgeStage[]
): Promise<{ stage: HeadJudgeStage; bypass: boolean }> {
  const { stage } = await getMainJudgeSelection(mainJudgeUserId, competitionId);
  if (isAdmin && stage === "finalised") return { stage, bypass: true };
  if (!allowed.includes(stage)) {
    throw new Error(stageLockedMessage(stage));
  }
  return { stage, bypass: false };
}

const PLACEMENT_STAGES: HeadJudgeStage[] = ["longlist", "shortlist", "selection"];

function prizeTypeOf(
  prizes: PrizeWithType[],
  prizeId: string | null | undefined
): PrizeTypeValue | null {
  if (!prizeId) return null;
  return prizes.find((prize) => prize.id === prizeId)?.prizeType ?? null;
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
      review: true,
    },
  });
}

export async function setMainJudgeReceived(
  bookId: string,
  received: boolean,
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await requireMainJudgeStage(mainJudgeUserId, competitionId, isAdmin, ["longlist"]);
  const { book } = await getSelectionContext(bookId, competitionId);

  if (received) {
    if (book.status === "MAIN_RECEIVED") {
      return;
    }

    await prisma.book.update({
      where: { id: bookId },
      data: { status: "MAIN_RECEIVED" },
    });
    await markReceivedFilterSelectionsPosted([bookId], competitionId);
    after(() => notifySelectionsForwarded([bookId], competitionId));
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
  await requireMainJudgeStage(mainJudgeUserId, competitionId, isAdmin, ["longlist"]);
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
  const { stage, bypass } = await requireMainJudgeStage(
    mainJudgeUserId,
    competitionId,
    isAdmin,
    PLACEMENT_STAGES
  );
  const { book } = await getSelectionContext(bookId, competitionId);

  if (!isMainJudgeReceivedStatus(book.status)) {
    throw new Error("Mark the book as received before setting a prize.");
  }

  const existing = await getMainJudgeJudgement(bookId, mainJudgeUserId);
  const { prizes, awarded } = await loadPrizeCapacityContext(
    mainJudgeUserId,
    competitionId
  );
  if (
    !bypass &&
    !stageAllowsPlacement(
      stage,
      prizeTypeOf(prizes, existing?.prizeId),
      prizeTypeOf(prizes, prizeId)
    )
  ) {
    throw new Error(stageLockedMessage(stage));
  }

  if (prizeId) {
    if (book.status === "MAIN_REJECTED") {
      throw new Error("Cannot assign a prize to a rejected book.");
    }

    const prize = prizes.find((p) => p.id === prizeId);
    if (!prize) {
      throw new Error("Prize not found.");
    }

    if (existing?.prizeId !== prizeId) {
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
  await requireMainJudgeStage(mainJudgeUserId, competitionId, isAdmin, ["longlist"]);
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
  await requireMainJudgeStage(mainJudgeUserId, competitionId, isAdmin, ["longlist"]);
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

  await markReceivedFilterSelectionsPosted(uniqueIds, competitionId);
  after(() => notifySelectionsForwarded(uniqueIds, competitionId));
  revalidatePath("/dashboard");
}

/** Bulk reject. Skips already rejected or not in a selection. Forces receive first if needed. */
export async function bulkMainJudgeReject(bookIds: string[], competitionId: string) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await requireMainJudgeStage(mainJudgeUserId, competitionId, isAdmin, ["longlist"]);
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

  await markReceivedFilterSelectionsPosted(uniqueIds, competitionId);
  after(() => notifySelectionsForwarded(uniqueIds, competitionId));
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
  const { stage, bypass } = await requireMainJudgeStage(
    mainJudgeUserId,
    competitionId,
    isAdmin,
    PLACEMENT_STAGES
  );
  const uniqueIds = [...new Set(bookIds)];

  const capacity = await loadPrizeCapacityContext(mainJudgeUserId, competitionId);
  let targetPrize: PrizeWithType | null = null;
  if (prizeId) {
    targetPrize = capacity.prizes.find((prize) => prize.id === prizeId) ?? null;
    if (!targetPrize) return;
  }
  const targetType = targetPrize?.prizeType ?? null;

  for (const bookId of uniqueIds) {
    const context = await findSelectionContext(bookId, competitionId);
    if (!context) continue;
    const { book } = context;
    const existing = await getMainJudgeJudgement(bookId, mainJudgeUserId);

    if (
      !bypass &&
      !stageAllowsPlacement(
        stage,
        prizeTypeOf(capacity.prizes, existing?.prizeId),
        targetType
      )
    ) {
      continue;
    }

    if (prizeId && targetPrize) {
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

  await markReceivedFilterSelectionsPosted(uniqueIds, competitionId);
  after(() => notifySelectionsForwarded(uniqueIds, competitionId));
  revalidatePath("/dashboard");
}

export async function saveMainJudgeReview(
  bookId: string,
  feedback: string,
  competitionId: string
) {
  const { mainJudgeUserId, isAdmin } = await requireMainJudgeActor(competitionId);
  await requireMainJudgeStage(
    mainJudgeUserId,
    competitionId,
    isAdmin,
    PLACEMENT_STAGES
  );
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
      review: trimmed || null,
    },
    update: {
      review: trimmed || null,
    },
  });

  revalidatePath("/dashboard");
}

const STAGE_NOUN: Record<Exclude<HeadJudgeStage, "finalised">, string> = {
  longlist: "longlist",
  shortlist: "shortlist",
  selection: "selection",
};

/**
 * Submit the head judge's current stage:
 * longlist → creates their Selection as LONGLISTED and rejects every book not
 * on the longlist; shortlist → SHORTLISTED; selection → SELECTED, accepting
 * the placed books and rejecting the rest.
 */
export async function finaliseMainJudgeStage(competitionId: string) {
  const { mainJudgeUserId } = await requireMainJudgeActor(competitionId);
  const competition = await getCompetitionOrThrow(competitionId);
  const { profileId, selection, stage } = await getMainJudgeSelection(
    mainJudgeUserId,
    competitionId
  );
  if (stage === "finalised") {
    throw new Error("Placements have already been finalised.");
  }

  const prizes = await prisma.prize.findMany({
    select: { id: true, quantity: true, parentPrizeId: true, prizeType: true },
  });
  const prizeJudgements = await prisma.judgement.findMany({
    where: {
      judgeId: mainJudgeUserId,
      prizeId: { not: null },
      book: { submission: { competitionId } },
    },
    select: { bookId: true, prizeId: true },
  });

  const noun = STAGE_NOUN[stage];
  const { count, total } = stagePlacementProgress(
    prizeJudgements.map((judgement) => judgement.prizeId),
    prizes,
    STAGE_PRIZE_TYPE[stage]
  );
  if (total === 0) {
    throw new Error(`No ${noun} places are configured.`);
  }
  if (count !== total) {
    throw new Error(
      `Fill all ${total} ${noun} place${total === 1 ? "" : "s"} before finalising.`
    );
  }

  if (stage === "shortlist") {
    const { count: updated } = await prisma.selection.updateMany({
      where: { id: selection?.id, status: "LONGLISTED" },
      data: { status: "SHORTLISTED" },
    });
    if (updated === 0) {
      throw new Error("The shortlist has already been finalised.");
    }
    after(() => notifyStageResults(stage, competitionId, mainJudgeUserId));
    revalidatePath("/dashboard");
    return;
  }

  const scopedBooks = await prisma.book.findMany({
    where: {
      status: { in: [...SHORTLISTED_STATUSES] },
      submission: {
        competitionId,
        assignedJudge: { selections: { some: { competitionId } } },
      },
    },
    select: { id: true, status: true },
  });

  const isFinalStage = stage === "selection";
  const prizeBookIds = prizeJudgements.map((judgement) => judgement.bookId);
  const prizeBookIdSet = new Set(prizeBookIds);
  const rejectIds = scopedBooks
    .filter(
      (book) =>
        !prizeBookIdSet.has(book.id) &&
        !(isFinalStage && book.status === "MAIN_REJECTED")
    )
    .map((book) => book.id);

  const judgedAt = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      if (isFinalStage) {
        const { count: updated } = await tx.selection.updateMany({
          where: { id: selection?.id, status: "SHORTLISTED" },
          data: { status: "SELECTED" },
        });
        if (updated === 0) {
          throw new Error("Placements have already been finalised.");
        }
      } else {
        await tx.selection.create({
          data: {
            judgeId: profileId,
            competitionId,
            status: "LONGLISTED",
            reference: buildSelectionReference(
              "MJ",
              mainJudgeUserId,
              competition.startDate
            ),
          },
        });
      }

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
            data: isFinalStage
              ? { accepted: true, judgedAt }
              : { accepted: true },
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
      throw new Error("The longlist has already been finalised.");
    }
    throw error;
  }

  after(() => notifyStageResults(stage, competitionId, mainJudgeUserId));
  revalidatePath("/dashboard");
}
