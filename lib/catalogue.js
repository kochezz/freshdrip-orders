import { CATALOGUE } from "./config";
import { sql } from "./db";
import { buildCatalogue, buildFamilies } from "./pricing";

// Prices, pack sizes and wholesale groups come from Global Pricing in the ERP
// database (products, product_pack_prices, pricing_families), read fresh on
// every request, so a change there shows here at once.
export async function loadPricing() {
  const skus = CATALOGUE.map((c) => c.sku);
  const db = sql();
  const [rows, packs, fams] = await Promise.all([
    db`SELECT product_id, sku, is_active, selling_price_zmw, wholesale_price_zmw, pricing_family
         FROM products WHERE sku = ANY(${skus})`,
    db`SELECT pp.product_id, pp.pack_size, pp.label, pp.retail_pack_price_zmw, pp.wholesale_uplift_pct,
              pp.family_weight, pp.on_portal, pp.is_active
         FROM product_pack_prices pp JOIN products p ON p.product_id = pp.product_id
        WHERE p.sku = ANY(${skus})`,
    db`SELECT family_key, label, unit_label, threshold, note FROM pricing_families ORDER BY sort_order`,
  ]);
  return { catalogue: buildCatalogue(rows, packs), families: buildFamilies(fams) };
}

export async function loadFamilies() {
  const fams = await sql()`SELECT family_key, label, unit_label, threshold, note FROM pricing_families ORDER BY sort_order`;
  return buildFamilies(fams);
}

// Kept for older callers.
export async function loadCatalogue() {
  return (await loadPricing()).catalogue;
}
