import { test } from "node:test";
import assert from "node:assert/strict";

import {
  headJudgeStageFromStatus,
  stageAllowsBookChange,
  stageAllowsPlacement,
  stageAllowsReceiveAndReject,
} from "../src/lib/headJudgeStage";

test("stage follows the head judge selection status", () => {
  assert.equal(headJudgeStageFromStatus(null), "longlist");
  assert.equal(headJudgeStageFromStatus("LONGLISTED"), "shortlist");
  assert.equal(headJudgeStageFromStatus("SHORTLISTED"), "selection");
  assert.equal(headJudgeStageFromStatus("SELECTED"), "finalised");
});

test("longlist stage: books can only go on or off the longlist", () => {
  assert.equal(stageAllowsPlacement("longlist", null, "LONGLIST"), true);
  assert.equal(stageAllowsPlacement("longlist", "LONGLIST", null), true);
  assert.equal(stageAllowsPlacement("longlist", null, "SHORTLIST"), false);
  assert.equal(stageAllowsPlacement("longlist", null, "WINNER"), false);
  assert.equal(stageAllowsReceiveAndReject("longlist"), true);
});

test("shortlist stage: only longlisted books, moving to or from the shortlist", () => {
  assert.equal(stageAllowsBookChange("shortlist", null), false);
  assert.equal(stageAllowsPlacement("shortlist", "LONGLIST", "SHORTLIST"), true);
  assert.equal(stageAllowsPlacement("shortlist", "SHORTLIST", "LONGLIST"), true);
  assert.equal(stageAllowsPlacement("shortlist", "LONGLIST", null), false);
  assert.equal(stageAllowsPlacement("shortlist", "SHORTLIST", "WINNER"), false);
  assert.equal(stageAllowsReceiveAndReject("shortlist"), false);
});

test("selection stage: only shortlisted books, moving to or from a winner prize", () => {
  assert.equal(stageAllowsBookChange("selection", "LONGLIST"), false);
  assert.equal(stageAllowsPlacement("selection", "SHORTLIST", "WINNER"), true);
  assert.equal(stageAllowsPlacement("selection", "WINNER", "WINNER"), true);
  assert.equal(stageAllowsPlacement("selection", "WINNER", "SHORTLIST"), true);
  assert.equal(stageAllowsPlacement("selection", "SHORTLIST", "LONGLIST"), false);
});

test("nothing changes once finalised", () => {
  assert.equal(stageAllowsBookChange("finalised", "WINNER"), false);
  assert.equal(stageAllowsPlacement("finalised", "WINNER", "SHORTLIST"), false);
});
