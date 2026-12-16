import type { BookStatus } from "@prisma/client";

export type PipelineStage =
  | "entered"
  | "book_received"
  | "in_judging"
  | "final_result";

export type FinalResultOutcome =
  | "first_prize"
  | "second_prize"
  | "third_prize"
  | "childrens_prize"
  | "shortlisted"
  | "longlisted"
  | "not_selected";

export const PIPELINE_STAGES: { id: PipelineStage; label: string }[] = [
  { id: "entered", label: "Entered" },
  { id: "book_received", label: "Book received" },
  { id: "in_judging", label: "In judging" },
  { id: "final_result", label: "Final result" },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BOOK_RECEIVED_TO_JUDGING_DAYS = 14;

/**
 * Days after submission before SUB_RECEIVED advances to "In judging".
 * Reads BOOK_RECEIVED_TO_JUDGING_DAYS (positive integer); defaults to 14.
 */
export function getBookReceivedToJudgingDays(): number {
  const raw = process.env.BOOK_RECEIVED_TO_JUDGING_DAYS?.trim();
  if (!raw) {
    return DEFAULT_BOOK_RECEIVED_TO_JUDGING_DAYS;
  }

  const days = Number(raw);
  if (!Number.isSafeInteger(days) || days < 0) {
    throw new Error(
      "BOOK_RECEIVED_TO_JUDGING_DAYS must be a non-negative integer."
    );
  }

  return days;
}

export function stageIndex(stage: PipelineStage): number {
  return PIPELINE_STAGES.findIndex((s) => s.id === stage);
}

/** Whether the configured delay has elapsed since the submission date. */
export function hasReachedBookReceivedToJudgingDelay(
  submittedAt: Date | string,
  now: Date = new Date(),
  delayDays: number = getBookReceivedToJudgingDays()
): boolean {
  const submitted =
    typeof submittedAt === "string" ? new Date(submittedAt) : submittedAt;

  if (Number.isNaN(submitted.getTime())) {
    return false;
  }

  return now.getTime() - submitted.getTime() >= delayDays * DAY_MS;
}

/** Short label for tables / badges. */
export function formatOutcome(outcome: FinalResultOutcome): string {
  switch (outcome) {
    case "first_prize":
      return "1st Prize";
    case "second_prize":
      return "2nd Prize";
    case "third_prize":
      return "3rd Prize";
    case "childrens_prize":
      return "Children's Prize";
    case "shortlisted":
      return "Shortlisted";
    case "longlisted":
      return "Longlisted";
    case "not_selected":
      return "Not selected this year";
  }
}

/**
 * Warm informing message shown once results are announced.
 */
export function formatOutcomeMessage(outcome: FinalResultOutcome): string {
  switch (outcome) {
    case "first_prize":
      return "Congratulations — your book won 1st Prize!";
    case "second_prize":
      return "Congratulations — your book won 2nd Prize!";
    case "third_prize":
      return "Congratulations — your book won 3rd Prize!";
    case "childrens_prize":
      return "Congratulations — your book won the Children's Prize!";
    case "shortlisted":
      return "Your book was shortlisted — one of our top 10 entries this year.";
    case "longlisted":
      return "Your book made our longlist of 25 standout entries.";
    case "not_selected":
      return "Thank you for sharing your work with us. It wasn't selected for this year's lists, but we're grateful you entered and hope you'll consider entering again.";
  }
}

function prizeNameToOutcome(
  prizeName: string | null | undefined
): FinalResultOutcome | null {
  if (!prizeName) return null;

  const normalised = prizeName.trim().toLowerCase();

  if (
    normalised === "winner" ||
    normalised.includes("1st") ||
    normalised.includes("first")
  ) {
    return "first_prize";
  }

  if (
    normalised === "runner-up" ||
    normalised.includes("2nd") ||
    normalised.includes("second")
  ) {
    return "second_prize";
  }

  if (
    normalised === "third place" ||
    normalised.includes("3rd") ||
    normalised.includes("third")
  ) {
    return "third_prize";
  }

  if (normalised.includes("children")) {
    return "childrens_prize";
  }

  if (normalised.includes("shortlist")) {
    return "shortlisted";
  }

  if (normalised.includes("longlist")) {
    return "longlisted";
  }

  return null;
}

export type BookPipelineInput = {
  status: BookStatus;
  /** ISO string or Date — submission createdAt. */
  submittedAt: Date | string;
  /** Linked prize name when a judgement prizeId is set. */
  prizeName?: string | null;
  /** True when a judgement for this book has prizeId populated. */
  hasPrize: boolean;
  now?: Date;
};

export type BookPipelineResult = {
  stage: PipelineStage;
  outcome?: FinalResultOutcome;
  /** Display name for the awarded prize when status is PRIZEWINNER. */
  prizeLabel?: string;
};

/**
 * Map a real book status (+ submission age + prize) onto the applicant pipeline.
 */
export function bookStatusToPipeline({
  status,
  submittedAt,
  prizeName,
  hasPrize,
  now = new Date(),
}: BookPipelineInput): BookPipelineResult {
  switch (status) {
    case "SUBMITTED":
      return { stage: "entered" };

    case "SUB_RECEIVED":
      if (hasReachedBookReceivedToJudgingDelay(submittedAt, now)) {
        return { stage: "in_judging" };
      }
      return { stage: "book_received" };

    case "SUB_SELECTED":
    case "SUB_POSTED":
    case "SUB_FORWARDED":
    case "MAIN_RECEIVED":
      return { stage: "in_judging" };

    case "SUB_REJECTED":
    case "MAIN_REJECTED":
      return { stage: "final_result", outcome: "not_selected" };

    case "PRIZEWINNER": {
      // Final result only when both status and prize relation are set.
      if (!hasPrize || !prizeName?.trim()) {
        return { stage: "in_judging" };
      }

      const label = prizeName.trim();
      const prizeOutcome = prizeNameToOutcome(label);

      return {
        stage: "final_result",
        outcome: prizeOutcome ?? "first_prize",
        prizeLabel: label,
      };
    }

    default:
      return { stage: "entered" };
  }
}
