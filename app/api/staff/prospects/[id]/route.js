import { NextResponse } from "next/server";
import { currentStaff } from "@/lib/staff-req";
import { loadEngagements, loadProspect, updateProspect } from "@/lib/prospects-server";
import { OWNER_EDITOR_ROLES, PROSPECT_ROLES } from "@/lib/staff-token";

export const dynamic = "force-dynamic";
const denied = () => NextResponse.json({ error: "Your role can't use prospects." }, { status: 403 });

// One prospect and its visit history. [id] is the prospect_id, or the
// client_ref of a prospect added offline.
export async function GET(_req, { params }) {
  if (!PROSPECT_ROLES.includes(currentStaff()?.role)) return denied();
  const p = await loadProspect(params.id);
  if (!p) return NextResponse.json({ error: "Prospect not found" }, { status: 404 });
  return NextResponse.json({ prospect: p, engagements: await loadEngagements(p.prospect_id) }, { headers: { "Cache-Control": "no-store" } });
}

// Change what we know: contact, supplier, volume, price, status, GPS pin.
// Reassigning the owner is for managers and executives only.
export async function PATCH(req, { params }) {
  const staff = currentStaff();
  if (!PROSPECT_ROLES.includes(staff?.role)) return denied();
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Nothing was sent." }, { status: 400 });
  const r = await updateProspect(params.id, body, staff, { canReassign: OWNER_EDITOR_ROLES.includes(staff.role) });
  return NextResponse.json(r.body, { status: r.status });
}
