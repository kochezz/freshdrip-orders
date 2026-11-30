// Global Pricing as seeded by ERP migration 20261130b_pricing_single_source.sql
// (values of 30 Nov 2026). Tests read these as if from the database.
const IDS = { "FD-500ML-PREMIUM": "p1", "FD-500ML-REGULAR": "p2", "FD-750ML-REGULAR": "p3", "SACHET-WATER-500ML": "p4", "FD-5GAL-NEW": "p5", "FD-5GAL-REFILL": "p6" };
export const FAMILY = { "FD-500ML-PREMIUM": "bottled", "FD-500ML-REGULAR": "bottled", "FD-750ML-REGULAR": "bottled", "SACHET-WATER-500ML": "sachet", "FD-5GAL-NEW": "gallon", "FD-5GAL-REFILL": "gallon" };
const R = (sku, size, label, retail, uplift, weight, portal = true) => ({
  product_id: IDS[sku], pack_size: size, label, retail_pack_price_zmw: retail, wholesale_uplift_pct: uplift, family_weight: weight, on_portal: portal, is_active: true,
});
export const PACK_ROWS = [
  R("FD-500ML-PREMIUM", 24, "Pack of 24", 350, 0, 1), R("FD-500ML-PREMIUM", 12, "Pack of 12", 179, 5, 0.5), R("FD-500ML-PREMIUM", 1, "Single bottle", null, 0, 0.0417, false),
  R("FD-500ML-REGULAR", 24, "Pack of 24", 120, 0, 1), R("FD-500ML-REGULAR", 12, "Pack of 12", 62, 0, 0.5), R("FD-500ML-REGULAR", 1, "Single bottle", null, 0, 0.0417, false),
  R("FD-750ML-REGULAR", 24, "Pack of 24", 155, 0, 1), R("FD-750ML-REGULAR", 12, "Pack of 12", 80, 5, 0.5), R("FD-750ML-REGULAR", 1, "Single bottle", null, 0, 0.0417, false),
  R("SACHET-WATER-500ML", 18, "Pack of 18 sachets", 20, 0, 1),
  R("FD-5GAL-NEW", 1, "Per bottle · new bottle", null, 0, 1),
  R("FD-5GAL-REFILL", 1, "Per bottle · swap your empty", null, 0, 1),
];
export const FAMILY_ROWS = [
  { family_key: "bottled", label: "Bottled water", unit_label: "cases", threshold: 20, note: "", auto_at_till: false },
  { family_key: "gallon", label: "5 Gallon", unit_label: "bottles", threshold: 50, note: "", auto_at_till: true },
  { family_key: "sachet", label: "Sachets", unit_label: "packs", threshold: 20, note: "", auto_at_till: false },
];
// The ERP field catalogue shape (phone POS): product + packs + families.
export function phoneProduct(p) {
  const rows = PACK_ROWS.filter((r) => r.product_id === IDS[p.sku]);
  return { ...p, pricing_family: FAMILY[p.sku], packs: rows.map((r) => ({ size: r.pack_size, retail_pack_zmw: r.retail_pack_price_zmw, uplift: r.wholesale_uplift_pct / 100, weight: r.family_weight })) };
}
export const PHONE_FAMILIES = FAMILY_ROWS.map((f) => ({ key: f.family_key, label: f.label, unit: f.unit_label, threshold: f.threshold, auto_at_till: f.auto_at_till }));
