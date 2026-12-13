import { formatPkr } from '@/lib/money';
import { formatTime12 } from '@/lib/time-options';
import { placeMatches, routeEnds } from './coverage';
import { institutionShortName } from './institutions';
import type { LiveRoute } from './landing-data';

/** Routes whose destination names this campus, e.g. "Rawalpindi → H-11 / NUST" for NUST. */
export function routesToCampus<T extends { name: string }>(campus: string, routes: T[]): T[] {
  const short = institutionShortName(campus);
  return routes.filter((route) => {
    const to = routeEnds(route.name).to ?? route.name;
    return placeMatches(to, short) || placeMatches(to, campus);
  });
}

/** "07:10", "08:40" → "7:10 – 8:40 AM"; keeps both halves when they differ. */
export function timeWindow(times: string[]) {
  if (!times.length) return null;
  const sorted = [...times].sort();
  const first = formatTime12(sorted[0]);
  const last = formatTime12(sorted[sorted.length - 1]);
  if (first === last) return first;
  return first.slice(-2) === last.slice(-2) ? `${first.slice(0, -3)} – ${last}` : `${first} – ${last}`;
}

/**
 * The line under a campus's name: how many routes go there, then its morning
 * pickup window, or its fare while the office hasn't set any times.
 */
export function campusSummary(campus: string, routes: LiveRoute[]) {
  const mine = routesToCampus(campus, routes);
  if (!mine.length) return 'Routes and fares';
  const count = `${mine.length} route${mine.length === 1 ? '' : 's'}`;
  const window = timeWindow(mine.flatMap((route) => route.times?.pickup ?? []));
  if (window) return `${count} · ${window}`;
  const prices = mine.map((route) => route.price);
  const lowest = Math.min(...prices);
  return `${count} · ${prices.every((price) => price === lowest) ? '' : 'from '}${formatPkr(lowest)}`;
}
