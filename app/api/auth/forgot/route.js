import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sendPinResetLink, sendPinResetRequest } from "@/lib/email";
import { normalisePhone } from "@/lib/phone";
import { RESET_MINUTES, allowRequest, makeResetToken, maskEmail } from "@/lib/pin-reset";

export const dynamic = "force-dynamic";

// "Forgot your PIN?" on the sign-in PIN step.
//   login has an email -> email a one-time reset link (30 minutes)
//   no email           -> ask the sales team to call the customer and reset it
export async function POST(req) {
  const { phone } = await req.json().catch(() => ({}));
  const stored = normalisePhone(phone);
  if (!stored) return NextResponse.json({ error: "Enter a Zambian mobile number." }, { status: 422 });
  if (!allowRequest(`pin-reset:${stored}`)) {
    return NextResponse.json({ error: "We've already sent a few reset requests for this number. Check your email, or call us on 0571 403 871." }, { status: 429 });
  }
  const [a] = await sql()`
    SELECT a.account_id, a.pin_hash, a.email, a.contact_name, a.is_active,
           COALESCE(c.trading_name, a.contact_name) AS business
      FROM portal_accounts a LEFT JOIN customers c ON c.customer_id = a.customer_id
     WHERE a.phone = ${stored}`;
  if (!a || !a.is_active) return NextResponse.json({ error: "We can't reset a PIN for this number. Call us on 0571 403 871." }, { status: 404 });

  if (a.email) {
    const origin = (process.env.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");
    const link = `${origin}/reset-pin?t=${encodeURIComponent(makeResetToken(a.account_id, a.pin_hash))}`;
    const sent = await sendPinResetLink({ to: a.email, name: a.contact_name, link, minutes: RESET_MINUTES });
    if (!sent?.ok) return NextResponse.json({ error: "We couldn't send the email just now. Please try again, or call us on 0571 403 871." }, { status: 502 });
    return NextResponse.json({ via: "email", to: maskEmail(a.email), minutes: RESET_MINUTES });
  }
  await sendPinResetRequest({ business: a.business, contactName: a.contact_name, phone: stored });
  return NextResponse.json({ via: "staff" });
}
