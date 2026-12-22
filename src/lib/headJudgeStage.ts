export type PrizeTypeValue = "LONGLIST" | "SHORTLIST" | "WINNER";

/**
 * Head judge stages, driven by the head judge's Selection status:
 * no Selection → longlist, LONGLISTED → shortlist, SHORTLISTED → selection,
 * SELECTED → finalised.
 */
export type HeadJudgeStage = "longlist" | "shortlist" | "selection" | "finalised";

export function headJudgeStageFromStatus(
  status: string | null | undefined
): HeadJudgeStage {
  switch (status) {
    case "LONGLISTED":
      return "shortlist";
    case "SHORTLISTED":
      return "selection";
    case "SELECTED":
    case "POSTED":
      return "finalised";
    default:
      return "longlist";
  }
}

/** The prize type each stage fills, and whose places the Finalise button counts. */
export const STAGE_PRIZE_TYPE: Record<
  Exclude<HeadJudgeStage, "finalised">,
  PrizeTypeValue
> = {
  longlist: "LONGLIST",
  shortlist: "SHORTLIST",
  selection: "WINNER",
};

/** Prize types a book can hold to be changed in this stage. */
const STAGE_EDITABLE_TYPES: Record<HeadJudgeStage, PrizeTypeValue[]> = {
  longlist: ["LONGLIST"],
  shortlist: ["LONGLIST", "SHORTLIST"],
  selection: ["SHORTLIST", "WINNER"],
  finalised: [],
};

/** Prize types a book can be given in this stage. */
const STAGE_TARGET_TYPES: Record<HeadJudgeStage, PrizeTypeValue[]> = {
  longlist: ["LONGLIST"],
  shortlist: ["SHORTLIST"],
  selection: ["WINNER"],
  finalised: [],
};

export function stagePlacementTypes(stage: HeadJudgeStage): PrizeTypeValue[] {
  return STAGE_TARGET_TYPES[stage];
}

/** Receiving, rejecting and clearing a placement only happen in the longlist stage. */
export function stageAllowsReceiveAndReject(stage: HeadJudgeStage): boolean {
  return stage === "longlist";
}

/**
 * Whether a book holding `currentType` (null = no placement) can have its
 * placement changed in this stage.
 */
export function stageAllowsBookChange(
  stage: HeadJudgeStage,
  currentType: PrizeTypeValue | null
): boolean {
  if (stage === "longlist") return true;
  if (stage === "finalised") return false;
  return (
    currentType != null && STAGE_EDITABLE_TYPES[stage].includes(currentType)
  );
}

/** Whether a book can move from `currentType` to `targetType` (null = clear) in this stage. */
export function stageAllowsPlacement(
  stage: HeadJudgeStage,
  currentType: PrizeTypeValue | null,
  targetType: PrizeTypeValue | null
): boolean {
  if (!stageAllowsBookChange(stage, currentType)) return false;
  if (targetType == null) return stage === "longlist";
  return STAGE_TARGET_TYPES[stage].includes(targetType);
}

export function stageLockedMessage(stage: HeadJudgeStage): string {
  switch (stage) {
    case "shortlist":
      return "Now that the longlist has been finalised, only longlisted books can be changed, and only by adding them to the shortlist.";
    case "selection":
      return "Now that the shortlist has been finalised, only shortlisted books can be changed, and only by awarding them a winning placement.";
    case "finalised":
      return "Now that the placements have been finalised, the status of the books can't be changed.";
    default:
      return "This book can't be changed.";
  }
}
