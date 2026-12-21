import { test } from "node:test";
import assert from "node:assert/strict";

import {
  stageResultRecipients,
  type StageResultBook,
} from "../src/lib/stageResultRecipients";

function book(
  entrant: string,
  title: string,
  prize: StageResultBook["prize"] = null
): StageResultBook {
  return {
    entrantId: entrant,
    entrantName: entrant.toUpperCase(),
    entrantEmail: `${entrant}@example.com`,
    title,
    prize,
  };
}

const longlist = { name: "Longlist", prizeType: "LONGLIST" as const };
const shortlist = { name: "Shortlist", prizeType: "SHORTLIST" as const };
const first = { name: "First Prize", prizeType: "WINNER" as const };

const books = [
  book("ann", "Ann One", longlist),
  book("ann", "Ann Two"),
  book("bob", "Bob One"),
  book("bob", "Bob Two"),
  book("cat", "Cat One", shortlist),
  book("dan", "Dan One", first),
  book("eve", "Eve One", longlist),
];

test("longlist: one email per entrant, naming only the longlisted books", () => {
  const result = stageResultRecipients("longlist", books);
  assert.deepEqual(
    result.successful.map((r) => [r.to, "bookTitles" in r ? r.bookTitles : []]),
    [
      ["ann@example.com", ["Ann One"]],
      ["cat@example.com", ["Cat One"]],
      ["dan@example.com", ["Dan One"]],
      ["eve@example.com", ["Eve One"]],
    ]
  );
  assert.deepEqual(result.unsuccessful, [
    { to: "bob@example.com", name: "BOB", bookTitles: ["Bob One", "Bob Two"] },
  ]);
});

test("shortlist: unsuccessful emails only go to longlisted entrants", () => {
  const result = stageResultRecipients("shortlist", books);
  assert.deepEqual(
    result.successful.map((r) => r.to),
    ["cat@example.com", "dan@example.com"]
  );
  assert.deepEqual(result.unsuccessful, [
    { to: "ann@example.com", name: "ANN", bookTitles: ["Ann One"] },
    { to: "eve@example.com", name: "EVE", bookTitles: ["Eve One"] },
  ]);
});

test("selection: winners get their prize names; shortlisted non-winners are told", () => {
  const result = stageResultRecipients("selection", books);
  assert.equal(result.kind, "prizes");
  assert.deepEqual(result.successful, [
    {
      to: "dan@example.com",
      name: "DAN",
      books: [{ title: "Dan One", prizeName: "First Prize" }],
    },
  ]);
  assert.deepEqual(result.unsuccessful, [
    { to: "cat@example.com", name: "CAT", bookTitles: ["Cat One"] },
  ]);
});
