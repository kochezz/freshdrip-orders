import { test } from "node:test";
import assert from "node:assert/strict";
import { PERIODS, periodFor, windowFor } from "../lib/periods.js";

const at = (iso) => new Date(iso).getTime();

test("periods: today, 7, 30, 90 days, 12 months; default 90", () => {
  assert.deepEqual(PERIODS.map((p) => p.key), ["today", "7", "30", "90", "365"]);
  assert.equal(periodFor(undefined).key, "90");
  assert.equal(periodFor("nonsense").key, "90");
  assert.equal(periodFor("7").days, 7);
  assert.equal(periodFor("30").key, "30"); // old ?days=30 links still work
});

test("today starts at midnight in Zambia and compares with yesterday to the same time", () => {
  // 09:20 in Lusaka = 07:20 UTC
  const [start, prevStart, prevEnd] = windowFor(periodFor("today"), at("2026-11-30T07:20:00Z"));
  assert.equal(start, "2026-11-29T22:00:00.000Z");
  assert.equal(prevStart, "2026-11-28T22:00:00.000Z");
  assert.equal(prevEnd, "2026-11-29T07:20:00.000Z");
});

test("today just after midnight in Zambia (still the previous day in UTC)", () => {
  // 00:30 on 30 Nov in Lusaka = 22:30 UTC on 29 Nov
  const [start] = windowFor(periodFor("today"), at("2026-11-29T22:30:00Z"));
  assert.equal(start, "2026-11-29T22:00:00.000Z");
});

test("7 days is the last 168 hours, compared with the 7 days before", () => {
  const now = at("2026-11-30T07:20:00Z");
  const [start, prevStart, prevEnd] = windowFor(periodFor("7"), now);
  assert.equal(start, "2026-11-23T07:20:00.000Z");
  assert.equal(prevStart, "2026-11-16T07:20:00.000Z");
  assert.equal(prevEnd, start);
});
