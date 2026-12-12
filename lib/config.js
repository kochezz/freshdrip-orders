// Everything a non-developer might want to change lives in this file.
// Prices are NOT here: they come live from the ERP (products.wholesale_price_zmw),
// so changing a price on the ERP's /pricing page changes it here too.

// ── Retail and wholesale ───────────────────────────────────────────────────
// Anyone can order any quantity at retail prices and collect it. Wholesale
// prices switch on automatically per product FAMILY once the basket holds
// enough of that family. Families never count toward each other, so cheap
// items can't unlock discounts on dear ones (19 sachet packs + 1 case of
// Premium does NOT make the Premium wholesale).
//   unit        what the threshold counts
//   threshold   how many units unlock wholesale on every line of the family
// A 24-pack counts 1 case, a 12-pack half a case (moqWeight below).
// Wholesale groups (thresholds, what counts) live in Global Pricing
// (pricing_families): lib/catalogue.js loadFamilies().

// Where retail (and any) orders can be collected. `stores` are the ERP stock
// locations the order is filled from: Crystal Castle has its own store; the
// factory sells from its finished-goods stores (every sellable warehouse
// except Crystal Castle).
export const PICKUP_POINTS = {
  factory: {
    label: "Factory outlet",
    address: "Plot No. 28441, 50/50 Kitwe Road, Chingola",
    contact: "Ask for anyone from the sales team",
    stores: { exclude: ["CC-001"] },
  },
  crystal_castle: {
    label: "Crystal Castle",
    address: "Shop No. 4, Permanent House, Kitwe Road, Chingola",
    contact: "Ask for Evelyn Lusaya",
    stores: { only: ["CC-001"] },
  },
};

// Customers can pay at pickup, or in advance by mobile money.
export const MOBILE_MONEY = {
  provider: "Airtel Money",
  number: "+260 571 403 871",
  dial: "+260571403871",
  name: "Izukanji Sinkonde",
  owner: "Vilagio Trading Limited",
  // The phone with this wallet is kept at Crystal Castle (Evelyn Lusaya
  // checks payments there, for both pickup points).
  walletAt: "Crystal Castle",
};

// Pickup orders not paid for and collected within this many hours of being
// "ready to collect" are cancelled and their stock goes back on sale (the
// ERP runs the check: pickup-expiry-service.js). Paid orders don't expire.
export const PICKUP_HOURS = 48;
export const PICKUP_RULE = `Pay and collect within ${PICKUP_HOURS} hours of our "ready to collect" message. Unpaid orders not collected by then are cancelled automatically and the stock goes back on sale.`;

// Kept for older links: the retail outlet is the Crystal Castle pickup point.
export const RETAIL_OUTLET = {
  name: "Crystal Castle",
  address: PICKUP_POINTS.crystal_castle.address,
};

// Products sold on the portal, in display order: names and pictures only.
// Prices, pack sizes, wholesale uplift and wholesale groups are NOT here:
// they come from Global Pricing in the ERP (products, product_pack_prices,
// pricing_families), see lib/catalogue.js. palletPacks: the "+1 pallet"
// shortcut (packs per pallet), display only.
export const CATALOGUE = [
  { sku: "FD-500ML-PREMIUM", name: "500ml Premium", tagline: "The Pinnacle of Purity", image: "/products/fd-500ml-premium.webp", palletPacks: { 24: 48 } },
  { sku: "FD-500ML-REGULAR", name: "500ml Regular", tagline: "Everyday Elegance", image: "/products/fd-500ml-regular.webp", palletPacks: { 24: 48 } },
  { sku: "FD-750ML-REGULAR", name: "750ml Regular", tagline: "The Dining Companion", image: "/products/fd-750ml-regular.webp", palletPacks: { 24: 48 } },
  { sku: "SACHET-WATER-500ML", name: "500ml Sachet", tagline: "Pure, made affordable", image: "/products/fd-sachet.webp" },
  { sku: "FD-5GAL-REFILL", name: "5 Gallon Refill", tagline: "Sustainable luxury for spaces", image: "/products/fd-5gal.webp" },
  { sku: "FD-5GAL-NEW", name: "5 Gallon New Bottle", tagline: "Enterprise-grade bulk hydration", image: "/products/fd-5gal.webp" },
];

// ── Loyalty ranking ────────────────────────────────────────────────────────
// Customers are ranked by packs bought in the last TIER_WINDOW_DAYS days.
// Counted: completed POS sales linked to the customer, plus DELIVERED portal
// orders (so ordering and cancelling earns nothing). Ranking only for now:
// tiers carry no discount. Thresholds are a starting point; tune them once
// real sales flow through the ERP.
export const TIER_WINDOW_DAYS = 90;
export const TIERS = [
  { key: "member", name: "Member", minPacks: 0 },
  { key: "bronze", name: "Bronze", minPacks: 20 },
  { key: "silver", name: "Silver", minPacks: 60 },
  { key: "gold", name: "Gold", minPacks: 150 },
  { key: "platinum", name: "Platinum", minPacks: 400 },
];

export function tierFor(packs) {
  let t = TIERS[0];
  for (const x of TIERS) if (packs >= x.minPacks) t = x;
  const next = TIERS[TIERS.indexOf(t) + 1] || null;
  return { ...t, packs, next, toNext: next ? Math.max(0, Math.ceil(next.minPacks - packs)) : 0 };
}

// Units per pack when counting POS sales (sold by the unit) as packs.
// SKU prefix -> units in one pack. Ice and anything unlisted is excluded
// from pack counts (still counted in revenue).
export const PACK_UNITS = [
  ["FD-5GAL", 1],
  ["SACHET", 18],
  ["FD-500ML", 24],
  ["FD-750ML", 24],
];

// Order statuses, in the order customers see them.
export const STATUSES = [
  { key: "submitted", label: "Submitted", help: "We have your order and will confirm it shortly." },
  { key: "confirmed", label: "Confirmed", help: "Quantities, price and delivery are agreed." },
  { key: "ready", label: "Ready", help: "Packed and ready to collect or load." },
  { key: "dispatched", label: "On the way", help: "Your order has left Chingola." },
  { key: "delivered", label: "Delivered", help: "Delivered or collected." },
];
export const CANCELLED = { key: "cancelled", label: "Cancelled", help: "This order was cancelled." };
export const ALL_STATUS_KEYS = [...STATUSES.map((s) => s.key), CANCELLED.key];

// Collection orders skip "On the way": they are held for the customer, then
// closed by scanning the pickup QR at the counter (which records the sale).
export const COLLECT_STATUSES = [
  { key: "submitted", label: "Submitted", help: "We have your order and will get it ready." },
  { key: "ready", label: "Ready to collect", help: `Packed and held for you. Show your pickup QR code at the counter within ${48} hours.` },
  { key: "delivered", label: "Collected", help: "Collected. Thank you." },
];
export function statusesFor(fulfilment) {
  return fulfilment === "collect" ? COLLECT_STATUSES : STATUSES;
}
export function statusInfoFor(fulfilment, key) {
  return statusesFor(fulfilment).find((s) => s.key === key) || statusInfo(key);
}

export function statusInfo(key) {
  return STATUSES.find((s) => s.key === key) || (key === "cancelled" ? CANCELLED : { key, label: key, help: "" });
}

export const BUSINESS_TYPES = [
  "Shop / kantemba",
  "Distributor / depot",
  "Supermarket / chain",
  "Hotel / restaurant / bar",
  "Office / company",
  "Mine / contractor",
  "School / hospital / church",
  "Other",
];

export const COMPANY = {
  name: "Vilagio Trading Limited",
  address: "Plot 28441, Kitwe Road, Chingola, Zambia",
  phone: "0571 403 871",
  email: "sales@vilag.io",
};

// Mobile-network notice (Dec 2026): some Zambian mobile networks time out
// reaching the app's host, while Wi-Fi works. Shown as a banner on every page
// and on the "can't reach us" screen until the end of `until` (Lusaka time).
// To end it early, set `until` to a past date. public/offline.html carries
// the same date: change both together.
export const NETWORK_NOTICE = {
  until: "2026-12-26",
  untilLabel: "Saturday 26 December",
};
