import { test } from "node:test";
import assert from "node:assert/strict";

import {
  countAwardsByPrizeId,
  isPrizeAtCapacity,
  prizeDisplayCounts,
  stagePlacementProgress,
  type PrizeCapacityRef,
} from "../src/lib/prizeCapacity";

const prizes: (PrizeCapacityRef & { prizeType: string })[] = [
  { id: "longlist", quantity: 20, parentPrizeId: null, prizeType: "LONGLIST" },
  { id: "shortlist", quantity: 10, parentPrizeId: "longlist", prizeType: "SHORTLIST" },
  { id: "first", quantity: 1, parentPrizeId: "shortlist", prizeType: "WINNER" },
  { id: "second", quantity: 1, parentPrizeId: "shortlist", prizeType: "WINNER" },
  { id: "third", quantity: 1, parentPrizeId: "shortlist", prizeType: "WINNER" },
  { id: "runner-up", quantity: 5, parentPrizeId: "shortlist", prizeType: "WINNER" },
];

const prize = (id: string) => prizes.find((p) => p.id === id)!;

function awards(counts: Record<string, number>): string[] {
  return Object.entries(counts).flatMap(([id, n]) => Array(n).fill(id));
}

const allAwarded = awards({
  longlist: 10,
  shortlist: 2,
  first: 1,
  second: 1,
  third: 1,
  "runner-up": 5,
});

test("longlist stage counts the longlist against its quantity", () => {
  assert.deepEqual(
    stagePlacementProgress(awards({ longlist: 12 }), prizes, "LONGLIST"),
    { count: 12, total: 20 }
  );
  assert.deepEqual(
    stagePlacementProgress(awards({ longlist: 20 }), prizes, "LONGLIST"),
    { count: 20, total: 20 }
  );
});

test("shortlist stage counts shortlisted books, not the rest of the longlist", () => {
  assert.deepEqual(
    stagePlacementProgress(
      awards({ longlist: 16, shortlist: 4 }),
      prizes,
      "SHORTLIST"
    ),
    { count: 4, total: 10 }
  );
});

test("selection stage totals the winner quantities", () => {
  assert.deepEqual(stagePlacementProgress(allAwarded, prizes, "WINNER"), {
    count: 8,
    total: 8,
  });
});

test("one empty winner prize keeps the selection short", () => {
  assert.deepEqual(
    stagePlacementProgress(
      awards({ longlist: 10, shortlist: 3, first: 1, second: 1, "runner-up": 5 }),
      prizes,
      "WINNER"
    ),
    { count: 7, total: 8 }
  );
});

test("an over-full prize counts only up to its quantity", () => {
  assert.deepEqual(
    stagePlacementProgress(
      awards({ shortlist: 3, first: 2, "runner-up": 5 }),
      prizes,
      "WINNER"
    ),
    { count: 6, total: 8 }
  );
});

test("chip counts include descendants", () => {
  const awarded = countAwardsByPrizeId(allAwarded);
  assert.deepEqual(prizeDisplayCounts(prize("longlist"), prizes, awarded), {
    current: 20,
    max: 20,
  });
  assert.deepEqual(prizeDisplayCounts(prize("shortlist"), prizes, awarded), {
    current: 10,
    max: 10,
  });
  assert.deepEqual(prizeDisplayCounts(prize("first"), prizes, awarded), {
    current: 1,
    max: 1,
  });
});

test("a full parent blocks its children for an unplaced book", () => {
  const awarded = countAwardsByPrizeId(awards({ longlist: 20 }));
  assert.equal(isPrizeAtCapacity(prize("longlist"), prizes, awarded), true);
  assert.equal(isPrizeAtCapacity(prize("shortlist"), prizes, awarded), true);
  assert.equal(isPrizeAtCapacity(prize("first"), prizes, awarded), true);
});

test("a book inside a full parent can still move to a child prize", () => {
  const awarded = countAwardsByPrizeId(awards({ longlist: 20 }));
  const opts = { ignorePrizeId: "longlist" };
  assert.equal(isPrizeAtCapacity(prize("longlist"), prizes, awarded, opts), false);
  assert.equal(isPrizeAtCapacity(prize("shortlist"), prizes, awarded, opts), false);
  assert.equal(isPrizeAtCapacity(prize("first"), prizes, awarded, opts), false);
});

test("a placed book can move back down inside full parents", () => {
  const awarded = countAwardsByPrizeId(
    awards({ longlist: 10, shortlist: 9, first: 1 })
  );
  assert.equal(
    isPrizeAtCapacity(prize("shortlist"), prizes, awarded, {
      ignorePrizeId: "first",
    }),
    false
  );
  assert.equal(
    isPrizeAtCapacity(prize("longlist"), prizes, awarded, {
      ignorePrizeId: "shortlist",
    }),
    false
  );
  assert.equal(
    isPrizeAtCapacity(prize("shortlist"), prizes, awarded, {
      ignorePrizeId: "longlist",
    }),
    true
  );
});

test("a full child does not block its siblings or parent", () => {
  const awarded = countAwardsByPrizeId(awards({ first: 1 }));
  assert.equal(isPrizeAtCapacity(prize("first"), prizes, awarded), true);
  assert.equal(isPrizeAtCapacity(prize("second"), prizes, awarded), false);
  assert.equal(isPrizeAtCapacity(prize("shortlist"), prizes, awarded), false);
});
