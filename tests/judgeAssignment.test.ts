import { test } from "node:test";
import assert from "node:assert/strict";

import {
  selectJudgeForSubmission,
  type JudgeAssignmentConfig,
  type FilterJudgeAllocation,
} from "../src/lib/judgeAssignment";

const config: JudgeAssignmentConfig = {
  booksPerRound: 10,
  maxBooksPerBucket: 100,
};

const headJudgeId = "head-judge";

function createFilterJudges(
  judgeABooks: number,
  judgeBBooks: number
): FilterJudgeAllocation[] {
  return [
    {
      id: "judge-a",
      assignmentOrder: 1,
      assignedBookCount: judgeABooks,
    },
    {
      id: "judge-b",
      assignmentOrder: 2,
      assignedBookCount: judgeBBooks,
    },
  ];
}

test("assigns the first submission to Judge A", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(0, 0),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-a");
  assert.equal(result.judgeType, "FILTER");
  assert.equal(result.round, 1);
  assert.equal(result.roundTarget, 10);
});

test("respects assignment order regardless of input order", () => {
  const judges = createFilterJudges(0, 0).reverse();

  const result = selectJudgeForSubmission(
    judges,
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-a");
});

test("continues assigning to Judge A before the round threshold", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(9, 0),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-a");
  assert.equal(result.roundTarget, 10);
});

test("moves to Judge B when Judge A reaches the round threshold", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(10, 0),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-b");
  assert.equal(result.round, 1);
});

test("moves to Judge B when Judge A exceeds the round threshold", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(12, 0),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-b");
  assert.equal(result.roundTarget, 10);
});

test("starts round two when both judges complete round one", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(10, 10),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-a");
  assert.equal(result.round, 2);
  assert.equal(result.roundTarget, 20);
});

test("accounts for books carried over from the previous round", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(14, 10),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-a");
  assert.equal(result.round, 2);
  assert.equal(result.roundTarget, 20);
  assert.equal(result.assignedBookCount, 14);

  assert.equal(
    result.roundTarget! - result.assignedBookCount!,
    6
  );
});

test("moves to Judge B after Judge A completes round two", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(20, 10),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-b");
  assert.equal(result.round, 2);
  assert.equal(result.roundTarget, 20);
});

test("skips a judge who has already reached a future round threshold", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(22, 10),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-b");
  assert.equal(result.round, 2);
});

test("allows selection of a judge just below maximum capacity", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(99, 100),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-a");
  assert.equal(result.roundTarget, 100);
});

test("skips a filter judge who has exceeded maximum capacity", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(102, 95),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, "judge-b");
});

test("assigns to the head judge when all filter judges are full", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(102, 100),
    headJudgeId,
    config
  );

  assert.equal(result.judgeId, headJudgeId);
  assert.equal(result.judgeType, "HEAD");
  assert.equal(result.round, null);
  assert.equal(result.roundTarget, null);
});

test("supports maximum capacity that is not divisible by books per round", () => {
  const result = selectJudgeForSubmission(
    createFilterJudges(90, 90),
    headJudgeId,
    {
      booksPerRound: 10,
      maxBooksPerBucket: 95,
    }
  );

  assert.equal(result.judgeId, "judge-a");
  assert.equal(result.roundTarget, 95);
});

test("rejects invalid allocation configuration", () => {
  assert.throws(
    () =>
      selectJudgeForSubmission(
        createFilterJudges(0, 0),
        headJudgeId,
        {
          booksPerRound: 0,
          maxBooksPerBucket: 100,
        }
      ),
    /Invalid judge assignment configuration/
  );
});

test("rejects missing filter judges", () => {
  assert.throws(
    () => selectJudgeForSubmission([], headJudgeId, config),
    /No filter judges have been configured/
  );
});

test("rejects a missing head judge", () => {
  assert.throws(
    () =>
      selectJudgeForSubmission(
        createFilterJudges(0, 0),
        "",
        config
      ),
    /No head judge has been configured/
  );
});

test("rejects duplicate assignment orders", () => {
  const judges = createFilterJudges(0, 0);

  judges[1].assignmentOrder = 1;

  assert.throws(
    () => selectJudgeForSubmission(judges, headJudgeId, config),
    /Invalid filter judge configuration/
  );
});