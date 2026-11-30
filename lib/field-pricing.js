// The phone POS price preview, from the same rules the ERP charges with:
// each product from the ERP catalogue (GET field-sales/catalogue) carries its
// unit prices, its wholesale group (pricing_family) and its packs from Global
// Pricing (packs: [{ size, retail_pack_zmw, uplift, weight }]); the catalogue
// also lists the wholesale groups (families). No prices are typed in here.
// The ERP re-prices every sale from its own database; this is only the
// on-screen preview.

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const packOf = (product, size) => (product.packs || []).find((p) => Number(p.size) === Number(size)) || null;

export function packSizesFor(product) {
  const sizes = (product.packs || []).map((p) => Number(p.size));
  return sizes.length ? sizes : null;
}

// Wholesale groups that reach their threshold on this cart and apply at the
// till / phone (auto_at_till), as the ERP works them out.
export function autoFamilies(lines, families) {
  const count = {};
  for (const l of lines) {
    const fam = l.product.pricing_family;
    if (!fam || !(l.packs > 0)) continue;
    const pk = packOf(l.product, l.packSize) || packOf(l.product, 1);
    count[fam] = (count[fam] || 0) + (pk ? Number(pk.weight || 0) : 0) * l.packs;
  }
  return new Set((families || []).filter((f) => f.auto_at_till && (count[f.key] || 0) + 1e-9 >= f.threshold).map((f) => f.key));
}

// Retail unless the agent ticked wholesale, a T2 (wholesale) customer buys at
// least the wholesale minimum, or the product's group reached its threshold
// on this sale and applies at the till (e.g. 5 gallon, 50 bottles).
export function unitPrice(product, units, customerTier, wholesale, autoWholesale = false) {
  const retail = Number(product.selling_price_zmw || 0);
  const ws = product.wholesale_price_zmw != null && product.wholesale_price_zmw !== "" ? Number(product.wholesale_price_zmw) : null;
  const minQty = product.wholesale_min_qty != null ? Number(product.wholesale_min_qty) : null;
  let tier = "retail";
  if (ws != null && ws > 0) {
    const qualifies = customerTier === "T2" && (minQty == null || units >= minQty);
    if (qualifies || autoWholesale || wholesale) tier = "wholesale";
  }
  return { tier, unit: tier === "wholesale" ? ws : retail };
}

// One cart line: { product, packSize, packs } -> priced line.
// `quoted` (optional): the tier a portal order line was sold at; it wins, as in the ERP.
export function priceLine({ product, packSize, packs, quoted }, customerTier, wholesale, autoWholesale = false) {
  const units = packSize * packs;
  const q = quoted === "wholesale" || quoted === "retail" ? quoted : null;
  let { tier, unit } = q ? unitPrice(product, units, null, q === "wholesale") : unitPrice(product, units, customerTier, wholesale, autoWholesale);
  if (q === "retail" && tier !== "retail") { tier = "retail"; unit = Number(product.selling_price_zmw || 0); }
  const pk = packOf(product, packSize);
  const uplift = pk ? Number(pk.uplift || 0) : 0;
  const fixed = tier === "retail" && pk && pk.retail_pack_zmw != null ? Number(pk.retail_pack_zmw) : null;
  const packZmw = fixed != null ? round2(fixed) : round2(unit * packSize * (1 + uplift));
  return { units, tier, packZmw, totalZmw: round2(packZmw * packs) };
}

export function priceCart(lines, { customerTier = null, wholesale = false, discountPercent = 0, families = [] } = {}) {
  const live = lines.filter((l) => l.packs > 0);
  const auto = autoFamilies(live, families);
  const priced = live.map((l) => ({ ...l, ...priceLine(l, customerTier, wholesale, auto.has(l.product.pricing_family)) }));
  const subtotal = round2(priced.reduce((s, l) => s + l.totalZmw, 0));
  const discount = discountPercent ? round2((subtotal * Math.min(discountPercent, 100)) / 100) : 0;
  return { lines: priced, subtotal, discount, total: round2(subtotal - discount) };
}

// Retail and wholesale price of one pack, for "you save" displays.
export function packSavings(product, packSize) {
  const ws = product.wholesale_price_zmw != null && product.wholesale_price_zmw !== "" ? Number(product.wholesale_price_zmw) : null;
  if (!(ws > 0) || !(Number(product.selling_price_zmw) > 0)) return null;
  const retail = priceLine({ product, packSize, packs: 1 }, null, false);
  const whole = priceLine({ product, packSize, packs: 1 }, null, true);
  if (retail.tier !== "retail" || whole.tier !== "wholesale") return null;
  return { retailZmw: retail.packZmw, wholesaleZmw: whole.packZmw, saveZmw: round2(retail.packZmw - whole.packZmw) };
}
