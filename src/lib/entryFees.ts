import "server-only";

import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  COMPETITION_CACHE_SECONDS,
  COMPETITIONS_CACHE_TAG,
  getCurrentCompetition,
} from "@/lib/competition";

function utcToday(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
}

function toUtcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export type CompetitionEntryFees = {
  name: string;
  feeSingleBook: number;
  feeMultipleBooks: number;
};

export type CompetitionEntryFeeRow = {
  name: string;
  fromDate: Date | null;
  toDate: Date | null;
  feeSingleBook: number;
  feeMultipleBooks: number;
  isDefault: boolean;
};

function formatGbp(amount: number): string {
  return `£${amount.toLocaleString("en-GB")}`;
}

export function formatEntryFeeDate(date: Date | null): string {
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

export function formatEntryFeeSingle(amount: number): string {
  return formatGbp(amount);
}

export function formatEntryFeeMultiple(amount: number): string {
  return `${formatGbp(amount)} per book`;
}

/** All entry-fee rows for a competition, ordered by fromDate then name. */
export async function listCompetitionEntryFees(
  competitionId: string
): Promise<CompetitionEntryFeeRow[]> {
  const fees = await prisma.entryFee.findMany({
    where: { competitionId },
    select: {
      name: true,
      fromDate: true,
      toDate: true,
      feeSingleBook: true,
      feeMultipleBooks: true,
      isDefault: true,
    },
    orderBy: [{ fromDate: "asc" }, { name: "asc" }],
  });

  return fees.map((fee) => ({
    name: fee.name,
    fromDate: fee.fromDate,
    toDate: fee.toDate,
    feeSingleBook: Number(fee.feeSingleBook),
    feeMultipleBooks: Number(fee.feeMultipleBooks),
    isDefault: fee.isDefault,
  }));
}

const cachedCompetitionEntryFees = unstable_cache(
  listCompetitionEntryFees,
  ["entry-fees:list"],
  { revalidate: COMPETITION_CACHE_SECONDS, tags: [COMPETITIONS_CACHE_TAG] }
);

/** Entry-fee rows for the current competition (if any), cached for display. */
export async function listCurrentCompetitionEntryFees(): Promise<{
  year: number;
  fees: CompetitionEntryFeeRow[];
} | null> {
  const competition = await getCurrentCompetition();
  if (!competition) return null;

  const fees = await cachedCompetitionEntryFees(competition.id);
  if (fees.length === 0) return null;

  return {
    year: competition.startDate.getUTCFullYear(),
    fees: fees.map((fee) => ({
      ...fee,
      fromDate: fee.fromDate ? new Date(fee.fromDate) : null,
      toDate: fee.toDate ? new Date(fee.toDate) : null,
    })),
  };
}

/**
 * Resolve entry fees for a competition: dated window matching today, else isDefault.
 */
export async function getCompetitionEntryFees(
  competitionId: string,
  now: Date = new Date()
): Promise<CompetitionEntryFees | null> {
  const today = toUtcDay(utcToday(now));

  const fees = await prisma.entryFee.findMany({
    where: { competitionId },
    select: {
      name: true,
      feeSingleBook: true,
      feeMultipleBooks: true,
      fromDate: true,
      toDate: true,
      isDefault: true,
    },
  });

  if (fees.length === 0) return null;

  const inWindow = fees.find((fee) => {
    if (!fee.fromDate || !fee.toDate) return false;
    const from = toUtcDay(fee.fromDate);
    const to = toUtcDay(fee.toDate);
    return today >= from && today <= to;
  });

  const selected = inWindow ?? fees.find((fee) => fee.isDefault) ?? null;
  if (!selected) return null;

  return {
    name: selected.name,
    feeSingleBook: Number(selected.feeSingleBook),
    feeMultipleBooks: Number(selected.feeMultipleBooks),
  };
}
