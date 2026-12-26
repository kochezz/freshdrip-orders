import { NextResponse } from "next/server";
import { hashPin, setSessionCookie } from "@/lib/auth";
import { sql } from "@/lib/db";
import { sendPinChanged } from "@/lib/email";
import { newPinErrors, pinFingerprint, readResetToken } from "@/lib/pin-reset";

export const dynamic = "force-dynamic";

const expired = { error: "This reset link has expired or was already used. Go back to sign in and ask for a new one." };

// Sets the new PIN from an emailed reset link, then signs the customer in.
export async function POST(req) {
  const { token, pin, pinConfirm } = await req.json().catch(() => ({}));
  const t = readResetToken(token);
  if (!t) return NextResponse.json(expired, { status: 410 });
  const errors = newPinErrors(pin, pinConfirm);
  if (Object.keys(errors).length) return NextResponse.json({ errors }, { status: 422 });

  const [a] = await sql()`SELECT account_id, pin_hash, email, contact_name, is_active FROM portal_accounts WHERE account_id = ${t.accountId}`;
  if (!a || !a.is_active || pinFingerprint(a.pin_hash) !== t.fingerprint) return NextResponse.json(expired, { status: 410 });

  // Only if the PIN is still the one the link was issued for (one use).
  const done = await sql()`
    UPDATE portal_accounts
       SET pin_hash = ${hashPin(pin)}, failed_attempts = 0, locked_until = NULL, last_login_at = now()
     WHERE account_id = ${a.account_id} AND pin_hash = ${a.pin_hash}
     RETURNING account_id`;
  if (!done.length) return NextResponse.json(expired, { status: 410 });

  if (a.email) await sendPinChanged({ to: a.email, name: a.contact_name });
  const res = NextResponse.json({ ok: true });
  setSessionCookie(res, a.account_id);
  return res;
}
