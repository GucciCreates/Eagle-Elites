import { formatPkr } from '@/lib/money';

/** One line for what riding costs: the flat fare, or the lowest. Null without routes. */
export function fareSummary(prices: number[]) {
  if (!prices.length) return null;
  const lowest = Math.min(...prices);
  return `${prices.every((price) => price === lowest) ? '' : 'From '}${formatPkr(lowest)} a month`;
}
