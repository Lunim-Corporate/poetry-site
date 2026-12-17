import "server-only";

import { prisma } from "@/lib/prisma";
import { getCurrentCompetition } from "@/lib/competition";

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

export type CompetitionEntryPriceRow = {
  name: string;
  fromDate: Date | null;
  toDate: Date | null;
  priceSingleBook: number;
  priceMultipleBooks: number;
  isDefault: boolean;
};

function formatGbp(amount: number): string {
  return `£${amount.toLocaleString("en-GB")}`;
}

export function formatEntryPriceDate(date: Date | null): string {
  if (!date) return "—";
  return date
    .toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    })
    .replace(/ /g, "\u00A0");
}

export function formatEntryPriceSingle(amount: number): string {
  return formatGbp(amount);
}

export function formatEntryPriceMultiple(amount: number): string {
  return `${formatGbp(amount)} per book`;
}

/** All entry-price rows for a competition, ordered by fromDate then name. */
export async function listCompetitionEntryPrices(
  competitionId: string
): Promise<CompetitionEntryPriceRow[]> {
  const prices = await prisma.entryPrice.findMany({
    where: { competitionId },
    select: {
      name: true,
      fromDate: true,
      toDate: true,
      priceSingleBook: true,
      priceMultipleBooks: true,
      isDefault: true,
    },
    orderBy: [{ fromDate: "asc" }, { name: "asc" }],
  });

  return prices.map((price) => ({
    name: price.name,
    fromDate: price.fromDate,
    toDate: price.toDate,
    priceSingleBook: Number(price.priceSingleBook),
    priceMultipleBooks: Number(price.priceMultipleBooks),
    isDefault: price.isDefault,
  }));
}

/** Entry-price rows for the current competition (if any). */
export async function listCurrentCompetitionEntryPrices(): Promise<{
  year: number;
  prices: CompetitionEntryPriceRow[];
} | null> {
  const competition = await getCurrentCompetition();
  if (!competition) return null;

  const prices = await listCompetitionEntryPrices(competition.id);
  if (prices.length === 0) return null;

  return {
    year: competition.startDate.getUTCFullYear(),
    prices,
  };
}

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
