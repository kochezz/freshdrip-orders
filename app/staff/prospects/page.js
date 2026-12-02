import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { getStaff } from "@/lib/erp";
import { OWNER_EDITOR_ROLES, PROSPECT_ROLES } from "@/lib/staff-token";
import { loadProspects, loadSegments } from "@/lib/prospects-server";
import StaffBar from "../StaffBar";
import ProspectsApp from "./ProspectsApp";

export const dynamic = "force-dynamic";
export const metadata = { title: "freshDRIP · Prospects" };

// Field prospecting: work the target list on the road. Filter by segment,
// log visits, add businesses that aren't on the list. Works with no signal
// once opened: changes wait on the phone and send when it's back online.
export default async function Prospects() {
  const staff = await getStaff();
  if (!PROSPECT_ROLES.includes(staff?.role)) redirect("/staff");
  const canReassign = OWNER_EDITOR_ROLES.includes(staff.role);
  const [prospects, segments, team] = await Promise.all([
    loadProspects(),
    loadSegments(),
    canReassign
      ? sql()`SELECT user_id, full_name FROM users WHERE COALESCE(is_active, true) AND role NOT IN ('counter', 'operator', 'viewer', 'super_viewer') ORDER BY full_name`
      : Promise.resolve([]),
  ]);
  return (
    <div className="staff">
      <StaffBar current="prospects" />
      <ProspectsApp
        initial={{ prospects: JSON.parse(JSON.stringify(prospects)), segments, at: new Date().toISOString() }}
        me={{ id: staff.user_id, name: staff.name, role: staff.role }}
        canReassign={canReassign}
        team={team.map((u) => ({ id: u.user_id, name: u.full_name }))}
      />
    </div>
  );
}
