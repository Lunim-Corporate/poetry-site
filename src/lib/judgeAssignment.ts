export type JudgeAssignmentConfig = {
  booksPerRound: number;
  maxBooksPerBucket: number;
};

export type FilterJudgeAllocation = {
  id: string;
  assignmentOrder: number;
  assignedBookCount: number;
};

export type JudgeAssignmentResult = {
  judgeId: string;
  judgeType: "FILTER" | "HEAD";
  round: number | null;
  roundTarget: number | null;
  assignedBookCount: number | null;
};

function parsePositiveInteger(
  value: string | undefined,
  variableName: string
): number {
  const parsed = Number(value);

  if (
    !value ||
    !Number.isSafeInteger(parsed) ||
    parsed <= 0
  ) {
    throw new Error(
      `${variableName} must be a positive integer.`
    );
  }

  return parsed;
}

export function getJudgeAssignmentConfig(): JudgeAssignmentConfig {
  return {
    booksPerRound: parsePositiveInteger(
      process.env.BOOKS_PER_ROUND,
      "BOOKS_PER_ROUND"
    ),
    maxBooksPerBucket: parsePositiveInteger(
      process.env.MAX_BOOKS_PER_BUCKET,
      "MAX_BOOKS_PER_BUCKET"
    ),
  };
}

/** How many books a filter judge must select before submitting. */
export function getBooksPerSelection(): number {
  return parsePositiveInteger(
    process.env.BOOKS_PER_SELECTION,
    "BOOKS_PER_SELECTION"
  );
}

export function selectJudgeForSubmission(
  filterJudges: FilterJudgeAllocation[],
  headJudgeId: string,
  config: JudgeAssignmentConfig
): JudgeAssignmentResult {
  const { booksPerRound, maxBooksPerBucket } = config;

  if (
    !Number.isSafeInteger(booksPerRound) ||
    booksPerRound <= 0 ||
    !Number.isSafeInteger(maxBooksPerBucket) ||
    maxBooksPerBucket <= 0
  ) {
    throw new Error("Invalid judge assignment configuration.");
  }

  if (!headJudgeId.trim()) {
    throw new Error("No head judge has been configured.");
  }

  if (filterJudges.length === 0) {
    throw new Error("No filter judges have been configured.");
  }

  const assignmentOrders = new Set<number>();
  const judgeIds = new Set<string>();

  for (const judge of filterJudges) {
    if (
      !judge.id.trim() ||
      judge.id === headJudgeId ||
      judgeIds.has(judge.id) ||
      !Number.isSafeInteger(judge.assignmentOrder) ||
      judge.assignmentOrder <= 0 ||
      assignmentOrders.has(judge.assignmentOrder) ||
      !Number.isSafeInteger(judge.assignedBookCount) ||
      judge.assignedBookCount < 0
    ) {
      throw new Error("Invalid filter judge configuration.");
    }

    assignmentOrders.add(judge.assignmentOrder);
    judgeIds.add(judge.id);
  }

  const orderedJudges = [...filterJudges].sort(
    (a, b) => a.assignmentOrder - b.assignmentOrder
  );

  // Exclude judges who have reached their maximum capacity.
  const availableJudges = orderedJudges.filter(
    (judge) =>
      judge.assignedBookCount < maxBooksPerBucket
  );

  // All filter judges are full.
  if (availableJudges.length === 0) {
    return {
      judgeId: headJudgeId,
      judgeType: "HEAD",
      round: null,
      roundTarget: null,
      assignedBookCount: null,
    };
  }

  // Determine the earliest incomplete round.
  const minimumAssignedBooks = Math.min(
    ...availableJudges.map(
      (judge) => judge.assignedBookCount
    )
  );

  const round =
    Math.floor(minimumAssignedBooks / booksPerRound) + 1;

  // Calculate the cumulative threshold for this round.
  const roundTarget = Math.min(
    round * booksPerRound,
    maxBooksPerBucket
  );

  // Select the first judge who has not completed this round.
  const selectedJudge = availableJudges.find(
    (judge) => judge.assignedBookCount < roundTarget
  );

  if (!selectedJudge) {
    throw new Error("Unable to determine the next filter judge.");
  }

  return {
    judgeId: selectedJudge.id,
    judgeType: "FILTER",
    round,
    roundTarget,
    assignedBookCount: selectedJudge.assignedBookCount,
  };
}