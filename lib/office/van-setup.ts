import { inVan, type Rider, type Trip, type Van } from '@/lib/office/trips';

/** One van in the "Assign Vehicle" table. No universities or no areas means all of them. */
export type VanColumn = { van: string; universities: string[]; areas: string[]; note: string };
/** A table kept to use again. */
export type VanSetup = { id: string; name: string; vans: VanColumn[] };

export const emptyColumn = (): VanColumn => ({ van: '', universities: [], areas: [], note: '' });
export const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

const fits = (column: VanColumn, rider: Rider) =>
  Boolean(column.van) && (!column.universities.length || column.universities.includes(rider.university ?? '')) && (!column.areas.length || column.areas.includes(rider.area));

/**
 * Which van each student gets. Whoever is already in a van that suits them
 * stays there; the others take the first one with a free seat, or the first
 * that suits them when all are full. null: none goes their way.
 */
export function seatStudents(riders: Rider[], columns: VanColumn[], vans: Van[]) {
  const free = new Map(columns.map((column) => [column.van, vans.find((van) => van.id === column.van)?.seats ?? 0]));
  const seats = new Map<string, string | null>();
  const put = (rider: Rider, van: string) => {
    seats.set(rider.id, van);
    free.set(van, free.get(van)! - 1);
  };
  const staying = riders.filter((rider) => columns.some((column) => column.van === rider.van && fits(column, rider)));
  staying.forEach((rider) => put(rider, rider.van!));
  for (const rider of riders) {
    if (seats.has(rider.id)) continue;
    const mine = columns.filter((column) => fits(column, rider));
    const best = mine.find((column) => free.get(column.van)! > 0) ?? mine[0];
    if (best) put(rider, best.van);
    else seats.set(rider.id, null);
  }
  return seats;
}

/** The table as the vans are now; one empty van when none is chosen. */
export function columnsOf(trip: Trip, noteOf: (van: string) => string | null): VanColumn[] {
  const columns = trip.vans.map((id) => {
    const inside = inVan(trip.riders, id);
    return { van: id, universities: unique(inside.map((rider) => rider.university ?? '')), areas: unique(inside.map((rider) => rider.area)), note: noteOf(id) ?? '' };
  });
  return columns.length ? columns : [emptyColumn()];
}
export const unique = (list: string[]) => [...new Set(list)].filter(Boolean).sort();
