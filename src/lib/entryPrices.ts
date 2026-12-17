import "server-only";

import { prisma } from "@/lib/prisma";

function utcToday(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
}

function toUtcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export type CompetitionEntryPrices = {
  name: string;
  priceSingleBook: number;
  priceMultipleBooks: number;
};

/**
 * Resolve entry prices for a competition: dated window matching today, else isDefault.
 */
export async function getCompetitionEntryPrices(
  competitionId: string,
  now: Date = new Date()
): Promise<CompetitionEntryPrices | null> {
  const today = toUtcDay(utcToday(now));

  const prices = await prisma.entryPrice.findMany({
    where: { competitionId },
    select: {
      name: true,
      priceSingleBook: true,
      priceMultipleBooks: true,
      fromDate: true,
      toDate: true,
      isDefault: true,
    },
  });

  if (prices.length === 0) return null;

  const inWindow = prices.find((price) => {
    if (!price.fromDate || !price.toDate) return false;
    const from = toUtcDay(price.fromDate);
    const to = toUtcDay(price.toDate);
    return today >= from && today <= to;
  });

  const selected = inWindow ?? prices.find((price) => price.isDefault) ?? null;
  if (!selected) return null;

  return {
    name: selected.name,
    priceSingleBook: Number(selected.priceSingleBook),
    priceMultipleBooks: Number(selected.priceMultipleBooks),
  };
}
