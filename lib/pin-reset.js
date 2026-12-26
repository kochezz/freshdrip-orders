import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Customer PIN reset by email link. The link carries the account, an expiry
// and a fingerprint of the PIN it replaces, signed with SESSION_SECRET. No
// database change: once the PIN changes, the fingerprint no longer matches,
// so a link works once and only until it expires.

export const RESET_MINUTES = 30;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET is missing or shorter than 32 characters.");
  return s;
}
const sign = (payload) => createHmac("sha256", secret()).update(`pin-reset:${payload}`).digest("base64url");
export const pinFingerprint = (pinHash) => createHash("sha256").update(String(pinHash || "")).digest("base64url").slice(0, 16);

export function makeResetToken(accountId, pinHash, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ a: accountId, f: pinFingerprint(pinHash), e: now + RESET_MINUTES * 60000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

// { accountId, fingerprint } or null if forged or expired. The caller must
// still check the fingerprint against the account's current PIN.
export function readResetToken(token, now = Date.now()) {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const { a, f, e } = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!a || !f || !e || e < now) return null;
    return { accountId: a, fingerprint: f };
  } catch {
    return null;
  }
}

// "w•••@vilag.io": enough for the owner to recognise, not to learn the address.
export function maskEmail(email) {
  const [user, domain] = String(email || "").split("@");
  if (!user || !domain) return "";
  return `${user[0]}${"•".repeat(Math.min(Math.max(user.length - 1, 3), 6))}@${domain}`;
}

// At most `max` reset requests per key per hour, on this server. Enough to
// stop someone flooding a customer's inbox or the sales team.
const hits = new Map();
export function allowRequest(key, { max = 3, windowMs = 3600000, now = Date.now() } = {}) {
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) { hits.set(key, list); return false; }
  list.push(now);
  hits.set(key, list);
  return true;
}

// A new PIN (registration, claiming, PIN reset): {} when fine.
export function newPinErrors(pin, pinConfirm) {
  const p = String(pin ?? ""), c = String(pinConfirm ?? "");
  if (!/^\d{4}$/.test(p)) return { pin: "Choose a 4-digit PIN." };
  if (/^(\d)\1{3}$/.test(p) || ["1234", "4321", "0123", "9876"].includes(p)) return { pin: "Pick a PIN that's harder to guess." };
  if (p !== c) return { pinConfirm: "The two PINs don't match." };
  return {};
}
