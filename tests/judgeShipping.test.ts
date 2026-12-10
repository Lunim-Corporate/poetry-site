import { test } from "node:test";
import assert from "node:assert/strict";

import {
  formatJudgeShippingAddress,
} from "../src/lib/judgeShipping";

test("formats a standard judge address", () => {
  const result = formatJudgeShippingAddress(
    "Demo Filter Judge A",
    "10 Demo Street\nCoventry\nCV1 1AA\nUnited Kingdom"
  );

  assert.deepEqual(result, {
    name: "Demo Filter Judge A",
    street: "10 Demo Street",
    town: "Coventry",
    postcode: "CV1 1AA",
    country: "United Kingdom",
  });
});

test("preserves multiple street address lines", () => {
  const result = formatJudgeShippingAddress(
    "Demo Filter Judge A",
    "Flat 2\n10 Demo Street\nCoventry\nCV1 1AA\nUnited Kingdom"
  );

  assert.deepEqual(result, {
    name: "Demo Filter Judge A",
    street: "Flat 2\n10 Demo Street",
    town: "Coventry",
    postcode: "CV1 1AA",
    country: "United Kingdom",
  });
});

test("supports Windows line endings", () => {
  const result = formatJudgeShippingAddress(
    "Demo Filter Judge A",
    "10 Demo Street\r\nCoventry\r\nCV1 1AA\r\nUnited Kingdom"
  );

  assert.equal(result?.street, "10 Demo Street");
  assert.equal(result?.town, "Coventry");
  assert.equal(result?.postcode, "CV1 1AA");
  assert.equal(result?.country, "United Kingdom");
});

test("removes unnecessary whitespace", () => {
  const result = formatJudgeShippingAddress(
    "  Demo Filter Judge A  ",
    " 10 Demo Street \n Coventry \n CV1 1AA \n United Kingdom "
  );

  assert.deepEqual(result, {
    name: "Demo Filter Judge A",
    street: "10 Demo Street",
    town: "Coventry",
    postcode: "CV1 1AA",
    country: "United Kingdom",
  });
});

test("rejects an empty recipient name", () => {
  const result = formatJudgeShippingAddress(
    " ",
    "10 Demo Street\nCoventry\nCV1 1AA\nUnited Kingdom"
  );

  assert.equal(result, null);
});

test("rejects an incomplete address", () => {
  const result = formatJudgeShippingAddress(
    "Demo Filter Judge A",
    "10 Demo Street\nCoventry\nCV1 1AA"
  );

  assert.equal(result, null);
});

test("rejects an empty address", () => {
  const result = formatJudgeShippingAddress(
    "Demo Filter Judge A",
    ""
  );

  assert.equal(result, null);
});

test("rejects an address containing an empty required line", () => {
  const result = formatJudgeShippingAddress(
    "Demo Filter Judge A",
    "10 Demo Street\nCoventry\n\nUnited Kingdom"
  );

  assert.equal(result, null);
});