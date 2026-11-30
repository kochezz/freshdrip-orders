import { CATALOGUE } from "./config.js";

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const round1 = (n) => Math.round(Number(n) * 10) / 10;

export const variantKey = (sku, perPack) => `${sku}:${perPack}`;

// Global Pricing (ERP database) is the only source of prices and pack rules:
//   erpRows    products: unit retail / wholesale price, active, wholesale group
//   packRows   product_pack_prices: pack sizes, fixed retail pack price
//              (null = unit x size), wholesale uplift %, how much a pack counts
//              toward its group, sold on the portal
// The portal's own list (config.js CATALOGUE) only adds names and pictures.
// A product with no price, or no pack sold on the portal, is left out, so the
// portal never shows a price the ERP doesn't hold.
export function buildCatalogue(erpRows, packRows) {
  const bySku = new Map(erpRows.map((r) => [r.sku, r]));
  const items = [];
  for (const c of CATALOGUE) {
    const p = bySku.get(c.sku);
    if (!p || p.is_active === false || !p.pricing_family) continue;
    const unit = p.wholesale_price_zmw == null ? null : Number(p.wholesale_price_zmw);
    const retailUnit = p.selling_price_zmw == null ? null : Number(p.selling_price_zmw);
    const hasWholesale = unit != null && unit > 0;
    const hasRetail = retailUnit != null && retailUnit > 0;
    if (!hasWholesale && !hasRetail) continue;
    const packs = (packRows || [])
      .filter((r) => r.product_id === p.product_id && r.is_active !== false && r.on_portal !== false)
      .sort((a, b) => Number(b.pack_size) - Number(a.pack_size));
    if (!packs.length) continue;
    items.push({
      sku: c.sku,
      name: c.name,
      tagline: c.tagline,
      image: c.image,
      family: p.pricing_family,
      productId: p.product_id,
      unitPrice: hasWholesale ? unit : null,
      sizes: packs.map((r) => {
        const perPack = Number(r.pack_size);
        const uplift = Number(r.wholesale_uplift_pct || 0) / 100;
        const packPrice = hasWholesale ? round2(unit * perPack * (1 + uplift)) : null;
        const retailPackPrice = r.retail_pack_price_zmw != null ? Number(r.retail_pack_price_zmw) : hasRetail ? round2(retailUnit * perPack) : null;
        return {
          key: variantKey(c.sku, perPack),
          perPack,
          label: r.label,
          moqWeight: Number(r.family_weight || 0),
          palletPacks: c.palletPacks?.[perPack] ?? null,
          uplift,
          packPrice, // wholesale
          perUnit: packPrice == null ? null : round2(packPrice / perPack),
          retailPackPrice,
        };
      }),
    });
  }
  return items;
}

// Wholesale groups (pricing_families) as { key: { key, label, unit, threshold, note } }.
export function buildFamilies(familyRows) {
  return Object.fromEntries((familyRows || []).map((f) => [f.family_key, {
    key: f.family_key, label: f.label, unit: f.unit_label, threshold: Number(f.threshold), note: f.note || "",
  }]));
}

// Every orderable pack size, keyed by variant key ("SKU:perPack").
export function variantIndex(catalogue) {
  const m = new Map();
  for (const c of catalogue) for (const s of c.sizes) m.set(s.key, { product: c, size: s });
  return m;
}

// How far each family is toward wholesale: { bottled: { count, threshold, qualifies, toGo, ... } }.
export function familyProgress(catalogue, qtyByKey, families) {
  const idx = variantIndex(catalogue);
  const out = Object.fromEntries(
    Object.entries(families || {}).map(([k, f]) => [k, { key: k, ...f, count: 0, inBasket: false }])
  );
  for (const [key, packs] of Object.entries(qtyByKey || {})) {
    const v = idx.get(key);
    if (!v || !(packs > 0) || !out[v.product.family]) continue;
    out[v.product.family].count += v.size.moqWeight * packs;
    out[v.product.family].inBasket = true;
  }
  for (const f of Object.values(out)) {
    f.count = round1(f.count);
    f.qualifies = f.count >= f.threshold;
    f.toGo = f.qualifies ? 0 : round1(f.threshold - f.count);
  }
  return out;
}

// Kept for older callers: bottled-water cases counted toward wholesale.
export function moqCount(catalogue, qtyByKey, families) {
  return familyProgress(catalogue, qtyByKey, families).bottled?.count || 0;
}

// Price a basket on the server. Never trusts prices sent by the browser.
// lines: [{ key: "SKU:perPack", packs }].
// Each line is wholesale when its family reached the threshold and the ERP
// holds a wholesale price, otherwise retail.
// Returns { lines, families, pricing, totalPacks, subtotal, retailTotal, saving, errors }.
// families: buildFamilies(...) from Global Pricing (required).
export function priceBasket(catalogue, rawLines, families) {
  const errors = [];
  const idx = variantIndex(catalogue);
  const merged = new Map();
  for (const l of Array.isArray(rawLines) ? rawLines : []) {
    const packs = Number(l?.packs);
    if (!Number.isInteger(packs) || packs <= 0) continue;
    if (packs > 10000) {
      errors.push(`Quantity for ${l.key} is too large. Call us for orders this size.`);
      continue;
    }
    if (!idx.has(l?.key)) {
      errors.push(`${l?.key} is not available on the portal.`);
      continue;
    }
    merged.set(l.key, (merged.get(l.key) || 0) + packs);
  }
  const fams = familyProgress(catalogue, Object.fromEntries(merged), families);
  const lines = [];
  for (const [key, packs] of merged.entries()) {
    const { product: c, size: s } = idx.get(key);
    const wholesale = fams[c.family]?.qualifies && s.packPrice != null;
    const packPrice = wholesale ? s.packPrice : s.retailPackPrice;
    if (packPrice == null) {
      errors.push(`freshDRIP ${c.name} is sold at wholesale only: add more to reach ${fams[c.family]?.threshold} ${fams[c.family]?.unit}.`);
      continue;
    }
    const retailPack = s.retailPackPrice ?? packPrice;
    lines.push({
      key,
      sku: c.sku,
      productId: c.productId,
      family: c.family,
      productName: `freshDRIP ${c.name}`,
      packLabel: s.label,
      perPack: s.perPack,
      packs,
      tier: wholesale ? "wholesale" : "retail",
      unitPrice: round2(packPrice / s.perPack),
      packPrice,
      retailPackPrice: retailPack,
      lineTotal: round2(packPrice * packs),
      retailTotal: round2(retailPack * packs),
    });
  }
  const totalPacks = lines.reduce((sum, l) => sum + l.packs, 0);
  const subtotal = round2(lines.reduce((sum, l) => sum + l.lineTotal, 0));
  const retailTotal = round2(lines.reduce((sum, l) => sum + l.retailTotal, 0));
  const tiers = new Set(lines.map((l) => l.tier));
  const pricing = tiers.size > 1 ? "mixed" : tiers.has("wholesale") ? "wholesale" : "retail";
  if (!lines.length && !errors.length) errors.push("Your basket is empty.");
  return {
    lines, families: fams, pricing, totalPacks, subtotal, retailTotal,
    saving: round2(retailTotal - subtotal),
    moqPacks: fams.bottled?.count || 0,
    errors,
  };
}

export const kwacha = (n) =>
  `K${Number(n || 0).toLocaleString("en-ZM", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
