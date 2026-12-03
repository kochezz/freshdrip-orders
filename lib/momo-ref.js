// Airtel Money transaction references.
//
// Customers may give the full transaction ID from their SMS or just its last
// 4 characters: staff find the payment in the wallet by amount, sender and
// that ending. The sale (receipt, ERP, accounts) always records the FULL ID,
// which staff copy from the wallet when they confirm the payment.

export const FULL_MIN = 8; // shorter than this isn't a whole Airtel transaction ID

export const normRef = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 40);

// "4821" or "a1b2": the last 4 characters only.
export const isLast4 = (s) => /^[A-Za-z0-9]{4}$/.test(normRef(s));

// How to show a customer's reference: "ending 4821" or the full ID.
export const refLabel = (s) => (isLast4(s) ? `ending ${normRef(s).toUpperCase()}` : normRef(s));

// What a customer typed: last 4, or the full ID. "" when fine.
export function customerRefProblem(s) {
  const r = normRef(s);
  if (!r) return "Enter the last 4 characters of the transaction ID from the Airtel Money SMS.";
  if (isLast4(r) || r.length >= FULL_MIN) return "";
  return "Enter just the last 4 characters of the transaction ID, or the whole ID.";
}

// What staff typed from the wallet: must be the full ID. "" when fine.
export function walletRefProblem(s) {
  const r = normRef(s);
  if (!r) return "Enter the Airtel Money transaction ID shown in the wallet.";
  if (r.length < FULL_MIN) return "Enter the full transaction ID from the wallet, not just the last digits: it goes on the receipt and in the accounts.";
  return "";
}

// Does the wallet ID end with what the customer gave? null when there's
// nothing to compare.
export function refMatches(walletRef, customerRef) {
  const w = normRef(walletRef).toUpperCase().replace(/\s/g, "");
  const c = normRef(customerRef).toUpperCase().replace(/\s/g, "");
  if (!w || !c) return null;
  return w.endsWith(c.slice(-4));
}
