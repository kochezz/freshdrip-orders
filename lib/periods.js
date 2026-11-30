// Insights periods (no database imports, so tests can load it).
// "Today" is the calendar day in Zambia (from midnight), compared with
// yesterday up to the same time. The others are the last N days, compared
// with the N days before.
export const PERIODS = [
  { key: "today", label: "Today", heading: "today", vs: "vs yesterday, same time", days: 1, today: true },
  { key: "7", label: "7 days", heading: "last 7 days", vs: "vs previous 7 days", days: 7 },
  { key: "30", label: "30 days", heading: "last 30 days", vs: "vs previous 30 days", days: 30 },
  { key: "90", label: "90 days", heading: "last 90 days", vs: "vs previous 90 days", days: 90 },
  { key: "365", label: "12 months", heading: "last 12 months", vs: "vs previous 12 months", days: 365 },
];
export function periodFor(key) {
  return PERIODS.find((p) => p.key === String(key)) || PERIODS.find((p) => p.key === "90");
}

const DAY_MS = 864e5;
const LUSAKA_OFFSET_MS = 2 * 3600e3; // UTC+2 all year (no daylight saving)
// [start, prevStart, prevEnd] as ISO timestamps for the SQL ($1, $2, $3).
export function windowFor(period, now = Date.now()) {
  if (period.today) {
    const start = Math.floor((now + LUSAKA_OFFSET_MS) / DAY_MS) * DAY_MS - LUSAKA_OFFSET_MS;
    return [start, start - DAY_MS, now - DAY_MS].map((t) => new Date(t).toISOString());
  }
  const start = now - period.days * DAY_MS;
  return [start, now - 2 * period.days * DAY_MS, start].map((t) => new Date(t).toISOString());
}
