import { prisma } from "@/lib/prisma";

function utcToday(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

/**
 * Prefer a competition whose entry window includes today (UTC calendar date).
 * If none are open, return the soonest competition that opens after today.
 */
export async function getCurrentCompetition() {
  const today = utcToday();

  const open = await prisma.competition.findFirst({
    where: {
      startDate: { lte: today },
      endDate: { gte: today },
    },
    orderBy: {
      startDate: "desc",
    },
  });

  if (open) {
    return open;
  }

  return prisma.competition.findFirst({
    where: {
      startDate: { gt: today },
    },
    orderBy: {
      startDate: "asc",
    },
  });
}
