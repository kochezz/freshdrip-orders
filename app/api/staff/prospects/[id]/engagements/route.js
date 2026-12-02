import { NextResponse } from "next/server";
import { currentStaff } from "@/lib/staff-req";
import { logEngagement } from "@/lib/prospects-server";
import { PROSPECT_ROLES } from "@/lib/staff-token";

export const dynamic = "force-dynamic";

// Log a visit, call or tasting. The log is append-only: a mistake is
// corrected by logging again, not by editing the old entry.
export async function POST(req, { params }) {
  const staff = currentStaff();
  if (!PROSPECT_ROLES.includes(staff?.role)) return NextResponse.json({ error: "Your role can't use prospects." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Nothing was sent." }, { status: 400 });
  const r = await logEngagement(params.id, body, staff);
  return NextResponse.json(r.body, { status: r.status });
}
