import test from "node:test";
import assert from "node:assert/strict";
import { cleanField, distanceKm, estimateUnits, findDuplicates, isOverdue, lusakaToday, nameSimilarity } from "../lib/prospects.js";

test("duplicate names match despite spelling and filler words", () => {
  assert.equal(nameSimilarity("Two Kalis", "2 Kali's"), 1);
  assert.equal(nameSimilarity("Two Kalis Bar", "Two Kalis"), 1);
  assert.equal(nameSimilarity("Protea Hotel by Marriott Chingola", "Protea Chingola"), 1);
  assert.ok(nameSimilarity("Kings Pub", "Mavs Pub") < 0.5);
});

test("findDuplicates flags close names and near neighbours, not strangers", () => {
  const existing = [
    { prospect_id: "a", prospect_ref: "CH-017", business_name: "Two Kalis", status: "not_contacted", lat: -12.53, lng: 27.85 },
    { prospect_id: "b", prospect_ref: "CH-020", business_name: "Kings Pub", status: "contacted", lat: null, lng: null },
  ];
  assert.deepEqual(findDuplicates({ business_name: "2 Kali's Bar" }, existing).map((d) => d.prospect_ref), ["CH-017"]);
  assert.deepEqual(findDuplicates({ business_name: "Queens Lounge", lat: -12.9, lng: 28.2 }, existing), []);
  // Same spot, partly matching name ("Kalis Grill" 30 m away) is flagged.
  assert.equal(findDuplicates({ business_name: "Kalis Grill", lat: -12.5302, lng: 27.85 }, existing)[0]?.prospect_ref, "CH-017");
});

test("estimate is size x segment factor, unknown size gives no estimate", () => {
  assert.equal(estimateUnits(64, 36), 2304);
  assert.equal(estimateUnits(283, 0.5), 142);
  assert.equal(estimateUnits(null, 36), null);
  assert.equal(estimateUnits("", 36), null);
});

test("cleanField validates what salespeople type", () => {
  assert.deepEqual(cleanField("actual_units_month", "1,200"), { ok: true, value: 1200 });
  assert.equal(cleanField("actual_units_month", "-3").ok, false);
  assert.deepEqual(cleanField("contact_name", "   "), { ok: true, value: null });
  assert.equal(cleanField("business_name", " ").ok, false);
  assert.equal(cleanField("status", "won").ok, true);
  assert.equal(cleanField("status", "maybe").ok, false);
  assert.equal(cleanField("zone", "Mars").ok, false);
  assert.equal(cleanField("next_action_date", "2026-12-09").value, "2026-12-09");
  assert.equal(cleanField("lat", "-12.5432199").value, -12.54322);
  assert.equal(cleanField("customer_id", "x").ok, false); // not editable here
});

test("overdue only counts open prospects with a past date (Lusaka calendar)", () => {
  const today = "2026-12-02";
  assert.equal(isOverdue({ status: "contacted", next_action_date: "2026-12-01" }, today), true);
  assert.equal(isOverdue({ status: "contacted", next_action_date: "2026-12-02" }, today), false);
  assert.equal(isOverdue({ status: "won", next_action_date: "2026-11-01" }, today), false);
  // 23:30 UTC on 1 Dec is already 2 Dec in Lusaka.
  assert.equal(lusakaToday(new Date("2026-12-01T23:30:00Z")), "2026-12-02");
});

test("distance is in km", () => {
  const d = distanceKm({ lat: -12.53, lng: 27.85 }, { lat: -12.54, lng: 27.85 });
  assert.ok(d > 1.0 && d < 1.2);
  assert.equal(distanceKm({ lat: -12.5, lng: 27.8 }, { lat: null, lng: null }), null);
});
