import type { BookStatus } from "@prisma/client";

export type PipelineStage =
  | "entered"
  | "book_posted"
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
  { id: "book_posted", label: "Book posted" },
  { id: "in_judging", label: "In judging" },
  { id: "final_result", label: "Final result" },
];

export function stageIndex(stage: PipelineStage): number {
  return PIPELINE_STAGES.findIndex((s) => s.id === stage);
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

/**
 * Map a real book status (+ optional prize) onto the applicant pipeline.
 */
export function bookStatusToPipeline(
  status: BookStatus,
  prizeName?: string | null
): { stage: PipelineStage; outcome?: FinalResultOutcome } {
  const prizeOutcome = prizeNameToOutcome(prizeName);

  if (prizeOutcome) {
    return { stage: "final_result", outcome: prizeOutcome };
  }

  switch (status) {
    case "SUBMITTED":
      return { stage: "entered" };
    case "SUB_RECEIVED":
      return { stage: "book_posted" };
    case "SUB_SELECTED":
    case "SUB_SENT":
    case "MAIN_RECEIVED":
      return { stage: "in_judging" };
    case "SUB_REJECTED":
    case "MAIN_REJECTED":
      return { stage: "final_result", outcome: "not_selected" };
    case "PRIZEWINNER":
      // Prefer the linked prize name (handled above); fall back if unset.
      return { stage: "final_result", outcome: "first_prize" };
    default:
      return { stage: "entered" };
  }
}
