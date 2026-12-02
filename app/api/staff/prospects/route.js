import { NextResponse } from "next/server";
import { currentStaff } from "@/lib/staff-req";
import { PROSPECT_ROLES } from "@/lib/staff-token";
import { createProspect, loadProspects, loadSegments } from "@/lib/prospects-server";

export const dynamic = "force-dynamic";

// Field prospecting. Every staff role except counter logins (blocked in
// middleware.js) can read and work prospects.
const denied = () => NextResponse.json({ error: "Your role can't use prospects." }, { status: 403 });

// The whole list plus segments: the phone caches this for offline use.
export async function GET() {
  const staff = currentStaff();
  if (!PROSPECT_ROLES.includes(staff?.role)) return denied();
  const [prospects, segments] = await Promise.all([loadProspects(), loadSegments()]);
  return NextResponse.json({ prospects, segments, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}

// Add a prospect that isn't on the list. 409 with { matches } when it may
// be a duplicate; resend with force: true to add it anyway.
export async function POST(req) {
  const staff = currentStaff();
  if (!PROSPECT_ROLES.includes(staff?.role)) return denied();
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Nothing was sent." }, { status: 400 });
  const r = await createProspect(body, staff);
  return NextResponse.json(r.body, { status: r.status });
}
