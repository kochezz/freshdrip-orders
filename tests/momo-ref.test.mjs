import { test } from "node:test";
import assert from "node:assert/strict";
import { isLast4, refLabel, customerRefProblem, walletRefProblem, refMatches } from "../lib/momo-ref.js";

test("customers may give the last 4 or the full ID", () => {
  assert.equal(customerRefProblem("4821"), "");
  assert.equal(customerRefProblem(" a1b2 "), "");
  assert.equal(customerRefProblem("MP261203.0954.A14821"), "");
  assert.match(customerRefProblem(""), /last 4/);
  assert.match(customerRefProblem("821"), /last 4/);
  assert.match(customerRefProblem("14821"), /last 4 characters/); // 5-7: neither
});

test("last 4 shows as an ending", () => {
  assert.equal(isLast4("4821"), true);
  assert.equal(refLabel("a1b2"), "ending A1B2");
  assert.equal(refLabel("MP261203.0954.A14821"), "MP261203.0954.A14821");
});

test("staff must record the full wallet ID", () => {
  assert.match(walletRefProblem("4821"), /full transaction ID/);
  assert.match(walletRefProblem(""), /Enter/);
  assert.equal(walletRefProblem("MP261203.0954.A14821"), "");
});

test("wallet ID is checked against the customer's ending", () => {
  assert.equal(refMatches("MP261203.0954.A14821", "4821"), true);
  assert.equal(refMatches("mp261203.0954.a14821", "MP261203.0954.A14821"), true);
  assert.equal(refMatches("MP261203.0954.A14822", "4821"), false);
  assert.equal(refMatches("MP261203.0954.A14821", ""), null);
});
