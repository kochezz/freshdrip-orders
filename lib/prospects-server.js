// Database reads and writes for field prospecting (server only).
import { sql } from "./db";
import { CONTACT_KEYS, EDITABLE, STATUS_KEYS, cleanField, findDuplicates, isInPerson, isUuid } from "./prospects";

const LIST_COLS = (db) => db`
  SELECT p.prospect_id, p.prospect_ref, p.client_ref, p.segment_key, p.business_name, p.zone, p.address,
         p.public_phone, p.known_info, p.priority, p.size_value::float AS size_value, p.other_skus, p.pitch,
         p.contact_name, p.contact_role, p.contact_phone, p.contact_email, p.current_supplier,
         p.actual_units_month::float AS actual_units_month, p.current_price_zmw::float AS current_price_zmw,
         p.payment_terms, p.delivery_window, p.status, p.lost_reason, p.next_action,
         to_char(p.next_action_date, 'YYYY-MM-DD') AS next_action_date,
         p.owner_id, u.full_name AS owner_name, p.lat::float AS lat, p.lng::float AS lng,
         p.customer_id, p.source, p.last_contact_at, p.created_at, p.updated_at,
         (SELECT count(*)::int FROM prospect_engagements e WHERE e.prospect_id = p.prospect_id) AS visits
    FROM prospects p
    LEFT JOIN users u ON u.user_id = p.owner_id`;

export async function loadSegments() {
  const db = sql();
  return db`
    SELECT s.segment_key, s.name, s.size_basis, s.primary_sku, s.units_per_size::float AS units_per_size,
           s.factor_note, s.sort_order, pr.wholesale_price_zmw::float AS unit_price_zmw
      FROM prospect_segments s
      LEFT JOIN products pr ON pr.sku = s.primary_sku
     WHERE s.is_active
     ORDER BY s.sort_order, s.name`;
}

export async function loadProspects() {
  const db = sql();
  return db`${LIST_COLS(db)} ORDER BY p.priority, p.business_name`;
}

export async function loadProspect(idOrClientRef) {
  if (!isUuid(idOrClientRef)) return null;
  const db = sql();
  const [p] = await db`${LIST_COLS(db)} WHERE p.prospect_id = ${idOrClientRef} OR p.client_ref = ${idOrClientRef}`;
  return p || null;
}

export async function loadEngagements(prospectId) {
  const db = sql();
  return db`
    SELECT e.engagement_id, e.client_ref, e.contact_type, e.happened_at, e.person_met, e.notes,
           e.status_before, e.status_after, e.next_action, to_char(e.next_action_date, 'YYYY-MM-DD') AS next_action_date,
           e.lat::float AS lat, e.lng::float AS lng, u.full_name AS by_name
      FROM prospect_engagements e
      LEFT JOIN users u ON u.user_id = e.created_by
     WHERE e.prospect_id = ${prospectId}
     ORDER BY e.happened_at DESC
     LIMIT 50`;
}

const fail = (status, error, extra = {}) => ({ status, body: { error, ...extra } });

// Create a prospect. Duplicates are refused (409, with the matches) unless
// force is set. Resending the same client_ref returns the existing row.
export async function createProspect(input, staff) {
  const db = sql();
  const clientRef = isUuid(input.client_ref) ? input.client_ref : null;
  if (clientRef) {
    const [had] = await db`SELECT prospect_id FROM prospects WHERE client_ref = ${clientRef}`;
    if (had) return { status: 200, body: { prospect: await loadProspect(had.prospect_id), duplicate_send: true } };
  }

  const vals = {};
  for (const name of ["business_name", "segment_key", "zone", "address", "public_phone", "known_info", "priority", "size_value",
    "contact_name", "contact_role", "contact_phone", "current_supplier", "next_action", "next_action_date", "lat", "lng"]) {
    if (input[name] === undefined || (input[name] === "" && name !== "business_name" && name !== "segment_key")) continue;
    const r = cleanField(name, input[name]);
    if (!r.ok) return fail(422, `${label(name)}: ${r.error}`);
    vals[name] = r.value;
  }
  if (!vals.business_name) return fail(422, "Give the business name");
  if (!vals.segment_key) return fail(422, "Pick a segment");
  const [seg] = await db`SELECT 1 FROM prospect_segments WHERE segment_key = ${vals.segment_key} AND is_active`;
  if (!seg) return fail(422, "Pick a segment from the list");

  if (!input.force) {
    const existing = await db`SELECT prospect_id, prospect_ref, business_name, status, lat::float AS lat, lng::float AS lng FROM prospects`;
    const dupes = findDuplicates({ business_name: vals.business_name, lat: vals.lat, lng: vals.lng }, existing);
    if (dupes.length) return fail(409, "This may already be on the list", { matches: dupes });
  }

  const [row] = await db`
    INSERT INTO prospects (client_ref, segment_key, business_name, zone, address, public_phone, known_info, priority,
                           size_value, contact_name, contact_role, contact_phone, current_supplier, next_action,
                           next_action_date, lat, lng, owner_id, source, created_by, updated_by)
    VALUES (${clientRef}, ${vals.segment_key}, ${vals.business_name}, ${vals.zone ?? null}, ${vals.address ?? null},
            ${vals.public_phone ?? null}, ${vals.known_info ?? null}, ${vals.priority ?? "B"}, ${vals.size_value ?? null},
            ${vals.contact_name ?? null}, ${vals.contact_role ?? null}, ${vals.contact_phone ?? null},
            ${vals.current_supplier ?? null}, ${vals.next_action ?? null}, ${vals.next_action_date ?? null},
            ${vals.lat ?? null}, ${vals.lng ?? null}, ${staff.user_id}, ${"Added in the field"}, ${staff.user_id}, ${staff.user_id})
    ON CONFLICT (client_ref) DO NOTHING
    RETURNING prospect_id`;
  const id = row?.prospect_id || (await db`SELECT prospect_id FROM prospects WHERE client_ref = ${clientRef}`)[0]?.prospect_id;
  return { status: 201, body: { prospect: await loadProspect(id) } };
}

// Update editable fields. Only fields present in the body change.
export async function updateProspect(idOrClientRef, input, staff, { canReassign = false } = {}) {
  const p = await loadProspect(idOrClientRef);
  if (!p) return fail(404, "Prospect not found");
  const sets = {};
  for (const [name, raw] of Object.entries(input || {})) {
    if (name === "owner_id") {
      if (!canReassign) return fail(403, "Only managers can reassign a prospect");
      if (raw && !isUuid(raw)) return fail(422, "Pick a salesperson");
      sets.owner_id = raw || null;
      continue;
    }
    if (!(name in EDITABLE)) continue;
    const r = cleanField(name, raw);
    if (!r.ok) return fail(422, `${label(name)}: ${r.error}`);
    sets[name] = r.value;
  }
  if (sets.segment_key) {
    const [seg] = await sql()`SELECT 1 FROM prospect_segments WHERE segment_key = ${sets.segment_key} AND is_active`;
    if (!seg) return fail(422, "Pick a segment from the list");
  }
  if (sets.owner_id) {
    const [u] = await sql()`SELECT 1 FROM users WHERE user_id = ${sets.owner_id} AND COALESCE(is_active, true) AND role <> 'counter'`;
    if (!u) return fail(422, "Pick an active salesperson");
  }
  const keys = Object.keys(sets);
  if (!keys.length) return { status: 200, body: { prospect: p } };

  // One UPDATE with a fixed column list; columns not being changed keep their value.
  const has = (k) => keys.includes(k);
  const v = (k) => (has(k) ? sets[k] : null);
  const db = sql();
  await db`
    UPDATE prospects SET
      business_name = CASE WHEN ${has("business_name")} THEN ${v("business_name")} ELSE business_name END,
      segment_key = CASE WHEN ${has("segment_key")} THEN ${v("segment_key")} ELSE segment_key END,
      zone = CASE WHEN ${has("zone")} THEN ${v("zone")} ELSE zone END,
      address = CASE WHEN ${has("address")} THEN ${v("address")} ELSE address END,
      public_phone = CASE WHEN ${has("public_phone")} THEN ${v("public_phone")} ELSE public_phone END,
      known_info = CASE WHEN ${has("known_info")} THEN ${v("known_info")} ELSE known_info END,
      priority = CASE WHEN ${has("priority")} THEN ${v("priority")} ELSE priority END,
      size_value = CASE WHEN ${has("size_value")} THEN ${v("size_value")}::numeric ELSE size_value END,
      other_skus = CASE WHEN ${has("other_skus")} THEN ${v("other_skus")} ELSE other_skus END,
      pitch = CASE WHEN ${has("pitch")} THEN ${v("pitch")} ELSE pitch END,
      contact_name = CASE WHEN ${has("contact_name")} THEN ${v("contact_name")} ELSE contact_name END,
      contact_role = CASE WHEN ${has("contact_role")} THEN ${v("contact_role")} ELSE contact_role END,
      contact_phone = CASE WHEN ${has("contact_phone")} THEN ${v("contact_phone")} ELSE contact_phone END,
      contact_email = CASE WHEN ${has("contact_email")} THEN ${v("contact_email")} ELSE contact_email END,
      current_supplier = CASE WHEN ${has("current_supplier")} THEN ${v("current_supplier")} ELSE current_supplier END,
      actual_units_month = CASE WHEN ${has("actual_units_month")} THEN ${v("actual_units_month")}::numeric ELSE actual_units_month END,
      current_price_zmw = CASE WHEN ${has("current_price_zmw")} THEN ${v("current_price_zmw")}::numeric ELSE current_price_zmw END,
      payment_terms = CASE WHEN ${has("payment_terms")} THEN ${v("payment_terms")} ELSE payment_terms END,
      delivery_window = CASE WHEN ${has("delivery_window")} THEN ${v("delivery_window")} ELSE delivery_window END,
      status = CASE WHEN ${has("status")} THEN ${v("status")} ELSE status END,
      lost_reason = CASE WHEN ${has("lost_reason")} THEN ${v("lost_reason")} ELSE lost_reason END,
      next_action = CASE WHEN ${has("next_action")} THEN ${v("next_action")} ELSE next_action END,
      next_action_date = CASE WHEN ${has("next_action_date")} THEN ${v("next_action_date")}::date ELSE next_action_date END,
      lat = CASE WHEN ${has("lat")} THEN ${v("lat")}::numeric ELSE lat END,
      lng = CASE WHEN ${has("lng")} THEN ${v("lng")}::numeric ELSE lng END,
      owner_id = CASE WHEN ${has("owner_id")} THEN ${v("owner_id")}::uuid ELSE owner_id END,
      updated_by = ${staff.user_id}, updated_at = now()
    WHERE prospect_id = ${p.prospect_id}`;
  return { status: 200, body: { prospect: await loadProspect(p.prospect_id) } };
}

// Log a visit, call or tasting and move the prospect on. Resending the same
// client_ref (an offline phone retrying) is accepted and changes nothing.
export async function logEngagement(idOrClientRef, input, staff) {
  const p = await loadProspect(idOrClientRef);
  if (!p) return fail(404, "Prospect not found. If you added it offline, sync that first.");
  const db = sql();
  const clientRef = isUuid(input.client_ref) ? input.client_ref : null;
  if (clientRef) {
    const [had] = await db`SELECT engagement_id FROM prospect_engagements WHERE client_ref = ${clientRef}`;
    if (had) return { status: 200, body: { prospect: p, duplicate_send: true } };
  }
  if (!CONTACT_KEYS.includes(input.contact_type)) return fail(422, "Pick how you made contact");
  const status = input.status ? input.status : p.status;
  if (!STATUS_KEYS.includes(status)) return fail(422, "Unknown status");
  const notes = clip(input.notes, 2000), person = clip(input.person_met, 200), next = clip(input.next_action, 300);
  const nd = cleanField("next_action_date", input.next_action_date ?? "");
  if (!nd.ok) return fail(422, `Next action date: ${nd.error}`);
  const lat = cleanField("lat", input.lat ?? ""), lng = cleanField("lng", input.lng ?? "");
  const gps = lat.ok && lng.ok && lat.value != null && lng.value != null ? { lat: lat.value, lng: lng.value } : null;
  let at = new Date();
  if (input.happened_at) {
    const t = new Date(input.happened_at);
    // Offline logs keep the time they were made (up to 14 days back, never in the future).
    if (!Number.isNaN(t.getTime()) && t <= new Date(Date.now() + 5 * 60e3) && t >= new Date(Date.now() - 14 * 864e5)) at = t;
  }

  await db`
    INSERT INTO prospect_engagements (client_ref, prospect_id, contact_type, happened_at, person_met, notes,
                                      status_before, status_after, next_action, next_action_date, lat, lng, created_by)
    VALUES (${clientRef}, ${p.prospect_id}, ${input.contact_type}, ${at.toISOString()}, ${person}, ${notes},
            ${p.status}, ${status}, ${next}, ${nd.value}, ${gps?.lat ?? null}, ${gps?.lng ?? null}, ${staff.user_id})
    ON CONFLICT (client_ref) DO NOTHING`;

  // First in-person visit with GPS pins the prospect on the map.
  const pin = gps && p.lat == null && isInPerson(input.contact_type);
  await db`
    UPDATE prospects SET
      status = ${status},
      next_action = ${next},
      next_action_date = ${nd.value}::date,
      last_contact_at = GREATEST(COALESCE(last_contact_at, ${at.toISOString()}::timestamptz), ${at.toISOString()}::timestamptz),
      contact_name = COALESCE(contact_name, ${person}),
      owner_id = COALESCE(owner_id, ${staff.user_id}::uuid),
      lat = CASE WHEN ${pin} THEN ${gps?.lat ?? null}::numeric ELSE lat END,
      lng = CASE WHEN ${pin} THEN ${gps?.lng ?? null}::numeric ELSE lng END,
      updated_by = ${staff.user_id}, updated_at = now()
    WHERE prospect_id = ${p.prospect_id}`;
  return { status: 201, body: { prospect: await loadProspect(p.prospect_id) } };
}

function clip(v, n) {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, n) : null;
}

const LABELS = {
  business_name: "Business name", segment_key: "Segment", zone: "Zone", size_value: "Size",
  actual_units_month: "Actual volume", current_price_zmw: "Price they pay", next_action_date: "Next action date",
  priority: "Priority", status: "Status", lat: "GPS", lng: "GPS",
};
const label = (k) => LABELS[k] || k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
