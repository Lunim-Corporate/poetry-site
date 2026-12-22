import { unstable_cache } from "next/cache";

import { prisma } from "@/lib/prisma";

/** Tag to pass to `revalidateTag` after editing competitions. */
export const COMPETITIONS_CACHE_TAG = "competitions";

/**
 * Competition lookups run on nearly every public page, so they're cached.
 * Must stay well above the database's ~5 minute auto-suspend, or the cache
 * refreshes themselves keep it awake.
 */
export const COMPETITION_CACHE_SECONDS = 60 * 60;

function utcToday(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

function ignoreCompetitionClose(): boolean {
  return process.env.IGNORE_COMPETITION_CLOSE?.trim().toLowerCase() === "true";
}

const cachedAnyCompetitionStarted = unstable_cache(
  async (todayIso: string) => {
    const started = await prisma.competition.findFirst({
      where: { startDate: { lte: new Date(todayIso) } },
      select: { id: true },
    });
    return started !== null;
  },
  ["competition:any-started"],
  { revalidate: COMPETITION_CACHE_SECONDS, tags: [COMPETITIONS_CACHE_TAG] },
);

/** Header "My Account" CTA: competition has started, or close-bypass is on. */
export async function shouldShowAccountNav(): Promise<boolean> {
  if (ignoreCompetitionClose()) {
    return true;
  }
  // Keyed by date so the answer can change at midnight without waiting for the cache.
  return cachedAnyCompetitionStarted(utcToday().toISOString());
}

const cachedCurrentCompetition = unstable_cache(
  async (todayIso: string) => {
    const today = new Date(todayIso);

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
  },
  ["competition:current"],
  { revalidate: COMPETITION_CACHE_SECONDS, tags: [COMPETITIONS_CACHE_TAG] },
);

type CachedCompetition = Awaited<ReturnType<typeof cachedCurrentCompetition>>;

/** The cache stores JSON, so dates come back as strings. */
function reviveCompetitionDates(
  competition: CachedCompetition,
): CachedCompetition {
  if (!competition) return competition;
  return {
    ...competition,
    startDate: new Date(competition.startDate),
    endDate: new Date(competition.endDate),
    createdAt: new Date(competition.createdAt),
    updatedAt: new Date(competition.updatedAt),
  };
}

/**
 * Prefer a competition whose entry window includes today (UTC calendar date).
 * If none are open, return the soonest competition that opens after today.
 */
export async function getCurrentCompetition() {
  return reviveCompetitionDates(
    await cachedCurrentCompetition(utcToday().toISOString()),
  );
}
