// Field prospecting: shared rules for the /staff/prospects screens and their
// API routes. Pure functions only (no database, no browser), so the same code
// runs on the server, in the browser and in tests.
// Tables: prospect_segments, prospects, prospect_engagements
// (ERP migration 20261202_field_prospecting.sql).

export const STATUSES = [
  { key: "not_contacted", label: "Not contacted", pill: "submitted" },
  { key: "contacted", label: "Contacted", pill: "confirmed" },
  { key: "meeting", label: "Meeting held", pill: "confirmed" },
  { key: "sample", label: "Sample / tasting", pill: "dispatched" },
  { key: "quote", label: "Quote sent", pill: "ready" },
  { key: "negotiating", label: "Negotiating", pill: "ready" },
  { key: "won", label: "Won (supplying)", pill: "delivered" },
  { key: "lost", label: "Lost", pill: "cancelled" },
  { key: "on_hold", label: "On hold", pill: "new" },
];
export const STATUS_KEYS = STATUSES.map((s) => s.key);
export const statusOf = (key) => STATUSES.find((s) => s.key === key) || STATUSES[0];
export const OPEN_STATUSES = STATUS_KEYS.filter((k) => k !== "won" && k !== "lost");

export const CONTACT_TYPES = [
  { key: "visit", label: "Visit", inPerson: true },
  { key: "call", label: "Call", inPerson: false },
  { key: "whatsapp", label: "WhatsApp", inPerson: false },
  { key: "email", label: "Email", inPerson: false },
  { key: "tasting", label: "Tasting / sample", inPerson: true },
  { key: "meeting", label: "Meeting", inPerson: true },
  { key: "quote", label: "Quote", inPerson: false },
  { key: "delivery", label: "Delivery", inPerson: true },
];
export const CONTACT_KEYS = CONTACT_TYPES.map((c) => c.key);
export const isInPerson = (key) => !!CONTACT_TYPES.find((c) => c.key === key)?.inPerson;

export const ZONES = ["Town Centre", "Nchanga South", "Kabundi Road", "Kitwe Road / Industrial", "Chiwempala", "Riverside", "Outlying"];
export const PRIORITIES = ["A", "B", "C"];

// Fields a salesperson may edit on a prospect (PATCH). Anything else is ignored.
export const EDITABLE = {
  business_name: "text", segment_key: "text", zone: "text", address: "text", public_phone: "text",
  known_info: "text", priority: "priority", size_value: "number", other_skus: "text", pitch: "text",
  contact_name: "text", contact_role: "text", contact_phone: "text", contact_email: "text",
  current_supplier: "text", actual_units_month: "number", current_price_zmw: "number",
  payment_terms: "text", delivery_window: "text", status: "status", lost_reason: "text",
  next_action: "text", next_action_date: "date", lat: "lat", lng: "lng",
};
const MAX_TEXT = 600;

// Clean one editable value. Returns { ok, value } or { ok: false, error }.
export function cleanField(name, raw) {
  const type = EDITABLE[name];
  if (!type) return { ok: false, error: `${name} can't be changed here` };
  if (raw === undefined) return { ok: false, error: "missing" };
  const empty = raw === null || String(raw).trim() === "";
  switch (type) {
    case "text": {
      if (empty) return name === "business_name" || name === "segment_key" ? { ok: false, error: "This can't be blank" } : { ok: true, value: null };
      const v = String(raw).trim().replace(/\s+/g, " ");
      if (v.length > MAX_TEXT) return { ok: false, error: "Too long (600 characters max)" };
      if (name === "business_name" && v.length < 2) return { ok: false, error: "Give the business name" };
      if (name === "zone" && !ZONES.includes(v)) return { ok: false, error: "Pick a zone from the list" };
      return { ok: true, value: v };
    }
    case "number": {
      if (empty) return { ok: true, value: null };
      const n = Number(String(raw).replace(/[, ]/g, ""));
      if (!Number.isFinite(n) || n < 0 || n > 1e9) return { ok: false, error: "Enter a number of 0 or more" };
      return { ok: true, value: Math.round(n * 100) / 100 };
    }
    case "priority":
      return PRIORITIES.includes(raw) ? { ok: true, value: raw } : { ok: false, error: "Priority is A, B or C" };
    case "status":
      return STATUS_KEYS.includes(raw) ? { ok: true, value: raw } : { ok: false, error: "Unknown status" };
    case "date": {
      if (empty) return { ok: true, value: null };
      const v = String(raw).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) return { ok: false, error: "Pick a date" };
      return { ok: true, value: v };
    }
    case "lat":
    case "lng": {
      if (empty) return { ok: true, value: null };
      const n = Number(raw);
      const lim = type === "lat" ? 90 : 180;
      if (!Number.isFinite(n) || Math.abs(n) > lim) return { ok: false, error: "Bad GPS position" };
      return { ok: true, value: Math.round(n * 1e6) / 1e6 };
    }
    default:
      return { ok: false, error: "unsupported" };
  }
}

// Estimated monthly units from a size figure and the segment factor
// (prospect_segments.units_per_size). Null when we don't know the size.
export function estimateUnits(size, factor) {
  const s = Number(size), f = Number(factor);
  if (size == null || size === "" || !Number.isFinite(s) || !Number.isFinite(f)) return null;
  return Math.round(s * f);
}

// Is the next action overdue? Dates are Lusaka calendar dates (YYYY-MM-DD).
export function lusakaToday(now = new Date()) {
  return new Date(now.getTime() + 2 * 3600e3).toISOString().slice(0, 10);
}
export function isOverdue(p, today = lusakaToday()) {
  return !!p.next_action_date && String(p.next_action_date).slice(0, 10) < today && OPEN_STATUSES.includes(p.status);
}

// Great-circle distance in km.
export function distanceKm(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371, rad = (d) => (Number(d) * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Duplicate check for "Add prospect". Names are compared after dropping
// punctuation, "the", legal suffixes and common words, so "Two Kalis",
// "2 Kali's" and "Two Kalis Bar" all match.
const STOP = new Set(["the", "ltd", "limited", "plc", "co", "company", "and", "of", "zambia", "chingola", "bar", "pub", "restaurant", "lodge", "hotel", "guest", "house", "club", "shop", "store", "branch"]);
const NUM = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
export function nameTokens(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/'s\b/g, "s")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .map((t) => NUM[t] || t)
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t))
    .filter((t) => t && !STOP.has(t));
}
export function nameSimilarity(a, b) {
  const A = new Set(nameTokens(a)), B = new Set(nameTokens(b));
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const t of A) if (B.has(t)) common++;
  return common / Math.min(A.size, B.size);
}

// Possible duplicates of a new prospect among existing ones: a close name,
// or anything within 75 m with a partly matching name.
export function findDuplicates(candidate, existing, { limit = 5 } = {}) {
  const out = [];
  for (const p of existing) {
    const sim = nameSimilarity(candidate.business_name, p.business_name);
    const km = distanceKm(candidate, p);
    const near = km != null && km <= 0.075;
    if (sim >= 0.99 || (sim >= 0.5 && (near || km == null)) || (near && sim > 0)) {
      out.push({ prospect_id: p.prospect_id, prospect_ref: p.prospect_ref, business_name: p.business_name, status: p.status, km, sim });
    }
  }
  return out.sort((x, y) => y.sim - x.sim || (x.km ?? 99) - (y.km ?? 99)).slice(0, limit);
}

export const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ""));
