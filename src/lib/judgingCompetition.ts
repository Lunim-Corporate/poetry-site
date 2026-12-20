import "server-only";

import { getCurrentCompetition } from "@/lib/competition";
import { prisma } from "@/lib/prisma";

export type JudgingCompetitionOption = {
  id: string;
  name: string;
};

export type JudgingCompetitionContext = {
  competition: { id: string; name: string; startDate: Date };
  /** All competitions, by start date (the dashboard dropdown shows when there is more than one). */
  competitions: JudgingCompetitionOption[];
};

/**
 * Competition a judge or admin is working on: their saved choice, else
 * getCurrentCompetition(), else the most recent competition that has started.
 */
export async function resolveJudgingCompetition(
  userId: string
): Promise<JudgingCompetitionContext | null> {
  const [user, competitions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { judgingCompetitionId: true },
    }),
    prisma.competition.findMany({
      select: { id: true, name: true, startDate: true },
      orderBy: { startDate: "asc" },
    }),
  ]);

  if (competitions.length === 0) return null;

  const saved = competitions.find(
    (competition) => competition.id === user?.judgingCompetitionId
  );
  const current = saved ? null : await getCurrentCompetition();
  const now = new Date();
  const fallback =
    [...competitions].reverse().find((competition) => competition.startDate <= now) ??
    competitions[0];

  const chosen =
    saved ??
    (current && competitions.find((competition) => competition.id === current.id)) ??
    fallback;

  return {
    competition: chosen,
    competitions: competitions.map(({ id, name }) => ({ id, name })),
  };
}

/** Parcel/finalisation reference, e.g. FJ-2027-1A2B3C4D. */
export function buildSelectionReference(
  prefix: "FJ" | "MJ",
  userId: string,
  competitionStartDate: Date
): string {
  return (
    `${prefix}-${competitionStartDate.getUTCFullYear()}-` +
    userId.replace(/-/g, "").slice(0, 8).toUpperCase()
  );
}

/** How many books a filter judge must select before submitting, for this competition. */
export async function getBooksPerSelection(competitionId: string): Promise<number> {
  const competition = await prisma.competition.findUnique({
    where: { id: competitionId },
    select: { booksPerSelection: true },
  });
  if (!competition) {
    throw new Error("Competition not found.");
  }
  return competition.booksPerSelection;
}

export async function getCompetitionOrThrow(competitionId: string) {
  const competition = await prisma.competition.findUnique({
    where: { id: competitionId },
    select: { id: true, startDate: true },
  });
  if (!competition) {
    throw new Error("Competition not found.");
  }
  return competition;
}
