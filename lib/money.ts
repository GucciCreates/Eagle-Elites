/**
 * The one way the app writes money: "PKR 14,000". Whole rupees, thousands
 * separators, the same on the landing page, student, driver and admin apps,
 * and in messages. A missing amount shows as a dash.
 */
export function formatPkr(amount: number | null | undefined) {
  if (amount == null || !Number.isFinite(amount)) return '—';
  return `PKR ${Math.round(amount).toLocaleString('en-PK')}`;
}
