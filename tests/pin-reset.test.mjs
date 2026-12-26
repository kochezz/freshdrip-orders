import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
const { makeResetToken, readResetToken, pinFingerprint, maskEmail, allowRequest, newPinErrors } = await import("../lib/pin-reset.js");

test("a reset link carries the account and the PIN it replaces", () => {
  const t = makeResetToken("acc-1", "scrypt$a$b", 1000);
  const r = readResetToken(t, 2000);
  assert.equal(r.accountId, "acc-1");
  assert.equal(r.fingerprint, pinFingerprint("scrypt$a$b"));
  assert.notEqual(r.fingerprint, pinFingerprint("scrypt$a$c")); // changed PIN: link no longer matches
});

test("expired or tampered links are refused", () => {
  const t = makeResetToken("acc-1", "h", 0);
  assert.equal(readResetToken(t, 31 * 60000), null);
  const [p, s] = makeResetToken("acc-1", "h").split(".");
  const forged = Buffer.from(JSON.stringify({ a: "acc-2", f: "x", e: Date.now() + 60000 })).toString("base64url");
  assert.equal(readResetToken(`${forged}.${s}`), null);
  assert.equal(readResetToken("junk"), null);
  assert.ok(readResetToken(`${p}.${s}`));
});

test("email is masked", () => {
  assert.equal(maskEmail("wphiri@vilag.io"), "w•••••@vilag.io");
  assert.equal(maskEmail("ab@x.com"), "a•••@x.com");
  assert.equal(maskEmail(""), "");
});

test("requests are capped per number", () => {
  const now = 10_000_000;
  assert.equal(allowRequest("k", { max: 2, now }), true);
  assert.equal(allowRequest("k", { max: 2, now }), true);
  assert.equal(allowRequest("k", { max: 2, now }), false);
  assert.equal(allowRequest("k", { max: 2, now: now + 3600001 }), true);
});

test("new PIN rules", () => {
  assert.deepEqual(newPinErrors("2580", "2580"), {});
  assert.ok(newPinErrors("1111", "1111").pin);
  assert.ok(newPinErrors("258", "258").pin);
  assert.ok(newPinErrors("2580", "2581").pinConfirm);
});
