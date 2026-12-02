import { sql } from "@/lib/db";
import { currentStaff } from "@/lib/staff-req";
import { PROSPECT_ROLES } from "@/lib/staff-token";
import { estimateUnits, isOverdue, lusakaToday, statusOf } from "@/lib/prospects";
import { loadProspects, loadSegments } from "@/lib/prospects-server";

export const dynamic = "force-dynamic";

// CSV downloads for field prospecting (open in Excel):
//   ?type=prospects   the pipeline, one row per prospect
//   ?type=visits      every logged visit / call / tasting, newest first
const cell = (v) => {
  if (v == null) return "";
  if (v instanceof Date) v = v.toISOString();
  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s; // CSV injection guard
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (header, rows) => "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const lusaka = (d) => (d ? new Date(new Date(d).getTime() + 2 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "");

export async function GET(req) {
  if (!PROSPECT_ROLES.includes(currentStaff()?.role)) return new Response("Your role can't use prospects.", { status: 403 });
  const type = new URL(req.url).searchParams.get("type") || "prospects";
  const stamp = lusakaToday();
  let name, csv;

  if (type === "prospects") {
    const [rows, segs] = await Promise.all([loadProspects(), loadSegments()]);
    const seg = Object.fromEntries(segs.map((s) => [s.segment_key, s]));
    const today = lusakaToday();
    name = `freshdrip-prospects-${stamp}.csv`;
    csv = toCsv(
      ["Ref", "Segment", "Business", "Zone", "Address", "Priority", "Status", "Owner", "Size basis", "Size", "Primary SKU",
        "Est. units / month", "Est. value / month (ZMW, wholesale)", "Actual units / month", "Current supplier", "Price they pay (ZMW)",
        "Payment terms", "Delivery window", "Contact", "Contact role", "Contact phone", "Contact email", "Public phone",
        "Next action", "Next action date", "Overdue", "Last contact", "Visits logged", "GPS", "What we know", "Pitch", "Source"],
      rows.map((p) => {
        const s = seg[p.segment_key] || {};
        const est = estimateUnits(p.size_value, s.units_per_size);
        return [p.prospect_ref, s.name || p.segment_key, p.business_name, p.zone, p.address, p.priority, statusOf(p.status).label,
          p.owner_name, s.size_basis, p.size_value, s.primary_sku, est, est != null && s.unit_price_zmw ? Math.round(est * s.unit_price_zmw) : "",
          p.actual_units_month, p.current_supplier, p.current_price_zmw, p.payment_terms, p.delivery_window,
          p.contact_name, p.contact_role, p.contact_phone, p.contact_email, p.public_phone,
          p.next_action, p.next_action_date, isOverdue(p, today) ? "Yes" : "", lusaka(p.last_contact_at), p.visits,
          p.lat != null ? `${p.lat},${p.lng}` : "", p.known_info, p.pitch, p.source];
      })
    );
  } else if (type === "visits") {
    const rows = await sql()`
      SELECT e.happened_at, p.prospect_ref, p.business_name, s.name AS segment, e.contact_type, e.person_met, e.notes,
             e.status_before, e.status_after, e.next_action, to_char(e.next_action_date, 'YYYY-MM-DD') AS next_action_date,
             e.lat::float AS lat, e.lng::float AS lng, u.full_name AS by_name
        FROM prospect_engagements e
        JOIN prospects p ON p.prospect_id = e.prospect_id
        LEFT JOIN prospect_segments s ON s.segment_key = p.segment_key
        LEFT JOIN users u ON u.user_id = e.created_by
       ORDER BY e.happened_at DESC`;
    name = `freshdrip-prospect-visits-${stamp}.csv`;
    csv = toCsv(
      ["When (Lusaka)", "Ref", "Business", "Segment", "Contact type", "Person met", "What we learned", "Status before", "Status after",
        "Next action", "Next action date", "GPS", "Logged by"],
      rows.map((e) => [lusaka(e.happened_at), e.prospect_ref, e.business_name, e.segment, e.contact_type, e.person_met, e.notes,
        e.status_before ? statusOf(e.status_before).label : "", e.status_after ? statusOf(e.status_after).label : "",
        e.next_action, e.next_action_date, e.lat != null ? `${e.lat},${e.lng}` : "", e.by_name])
    );
  } else {
    return new Response("Unknown report type", { status: 400 });
  }

  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
