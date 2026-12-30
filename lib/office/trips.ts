import { addDays } from '@/lib/date/pakistan';
import { closesAt, longDate, reached, type Kind, type Now, type RideSettings, type RideTime } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';

/**
 * The office's departure and arrival lists: who rides at each time, and in
 * which van. The office decides; this only counts and warns. Saving and
 * sending are checked again in the database (20270106000000_vans.sql).
 */
export type Van = { id: string; number: string; type: string; seats: number; running: boolean; driver: string | null; phone: string | null };
export type Rider = {
  id: string;
  name: string;
  phone: string | null;
  /** 'female' or 'male', as they signed up. */
  gender: string | null;
  university: string | null;
  area: string;
  stop: string | null;
  time: string;
  /** What the office chose. */
  van: string | null;
  /** What the student was told. */
  sent: string | null;
};
export type OnRoad = { time: string; van: string; road: string | null; late: number; /** For the students in it; sentNote is what they have. */ note: string | null; sentNote: string | null };
/** Another set of departures than the Regular ones, for some dates. */
export type Plan = { id: string; name: string; /** Coming dates that use it. */ days: string[]; /** The date it is meant for while it is not published. */ nextDay: string | null };
/** A named group of universities, to add them to a departure at once. */
export type Sector = { id: string; name: string; universities: string[] };
/** Everyone on one date, going one way. */
export type OfficeDay = { kind: Kind; date: string; times: RideTime[]; riders: Rider[]; onRoad: OnRoad[]; /** Cancelled departure → the one its students take. */ cancelled: Map<string, string>; /** The plan this date runs on; none = Regular. */ plan?: string | null; /** Going home, but with no time picked from that plan yet. */ unpicked?: number };
export type Trip = { time: RideTime; riders: Rider[]; /** In use on this trip, in the order of the van list. */ vans: string[]; left: Rider[]; extra: number; sent: boolean; changed: boolean };

export const OTHER_AREA = 'Other area';
export const ROADS = ['Margalla Road', 'Kashmir Highway'];
/** Two trips closer together than this can't be done by the same van. */
export const ROUND_TRIP = 110;

export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const later = (time: string, by: number) => {
  const at = (minutes(time) + by) % 1440;
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
};

/** The times shown for a day: those in use, and any other someone still has. */
export const timesFor = (day: OfficeDay) => day.times.filter((time) => time.kind === day.kind && ((time.active && runsOn(day, time)) || day.riders.some((rider) => rider.time === time.id)));

const runsOn = (day: OfficeDay, time: RideTime) => time.kind === 'arrival' || (time.plan ?? null) === (day.plan ?? null);

export function tripOf(day: OfficeDay, time: RideTime, vans: Van[]): Trip {
  const riders = day.riders.filter((rider) => rider.time === time.id);
  const used = vans.filter((van) => riders.some((rider) => rider.van === van.id));
  const left = riders.filter((rider) => !rider.van);
  const told = riders.some((rider) => rider.sent);
  const same = riders.every((rider) => rider.van === rider.sent) && used.every((van) => { const on = onRoad(day, time.id, van.id); return (on?.note ?? null) === (on?.sentNote ?? null); });
  return {
    time,
    riders,
    vans: used.map((van) => van.id),
    left,
    extra: used.reduce((sum, van) => sum + Math.max(0, inVan(riders, van.id).length - van.seats), 0),
    sent: riders.length > 0 && left.length === 0 && same,
    changed: told && !same,
  };
}
export const inVan = (riders: Rider[], van: string) => riders.filter((rider) => rider.van === van);
export const onRoad = (day: OfficeDay, time: string, van: string) => day.onRoad.find((item) => item.time === time && item.van === van);

/** The other trip that day this van is out on, too close to do both. */
export const busyWith = (day: OfficeDay, van: string, time: RideTime) =>
  day.times.find((other) => other.id !== time.id && other.kind === day.kind && !day.cancelled.has(other.id) && Math.abs(minutes(other.time) - minutes(time.time)) < ROUND_TRIP && day.riders.some((rider) => rider.time === other.id && rider.van === van));

/** When it has left every university. */
const lastGate = (time: RideTime) => [time.time, ...(time.gates ?? []).map((gate) => gate.time)].sort().at(-1)!;
export const hasLeft = (day: OfficeDay, time: RideTime, now: Now) => reached(now, { date: day.date, time: lastGate(time) });
export const hasClosed = (day: OfficeDay, time: RideTime, settings: RideSettings, now: Now) => reached(now, closesAt(settings, day.kind, day.date, time));

export type Tone = 'none' | 'good' | 'bad' | 'wait' | 'do';
/** What the office has to do next, in a few words. */
export function status(day: OfficeDay, trip: Trip, settings: RideSettings, now: Now): [Tone, string] {
  if (day.cancelled.has(trip.time.id)) return ['none', 'Cancelled'];
  if (!trip.riders.length) return ['none', 'Nobody yet'];
  if (hasLeft(day, trip.time, now)) return ['none', day.kind === 'arrival' ? 'Arrived' : 'Left'];
  if (trip.extra) return ['bad', `${trip.extra} extra`];
  if (trip.sent) return ['good', count(trip.vans.length, 'van')];
  if (!trip.left.length) return ['do', trip.changed ? 'Send again' : 'Ready to send'];
  if (trip.left.length < trip.riders.length) return ['do', `${trip.left.length} without a van`];
  return hasClosed(day, trip.time, settings, now) ? ['do', 'Choose vans'] : ['wait', 'Still open'];
}

/** Where a cancelled departure's students can go: those that day still to leave, first the next one that calls at all their universities. */
export function movesTo(day: OfficeDay, trip: Trip, now: Now) {
  const others = day.times.filter((other) => other.kind === 'departure' && other.active && runsOn(day, other) && other.id !== trip.time.id && other.time >= trip.time.time && !day.cancelled.has(other.id) && !reached(now, { date: day.date, time: other.time }));
  return others.sort((a, b) => missedBy(a, trip.riders).length - missedBy(b, trip.riders).length || a.time.localeCompare(b.time));
}
/** Universities of these students where a departure doesn't call. */
export const missedBy = (time: RideTime, riders: Rider[]) =>
  time.gates?.length ? [...new Set(riders.filter((rider) => !time.gates!.some((gate) => gate.university === rider.university)).map((rider) => rider.university ?? NO_UNIVERSITY))].sort() : [];

export const NO_UNIVERSITY = 'No university';
/** When a departure leaves someone's university. */
export const leavesFor = (time: RideTime, university: string | null) => time.gates?.find((gate) => gate.university === university)?.time ?? time.time;
/** Where a van picks up, in order: each university with its time and students. */
export function gatesOf(time: RideTime, riders: Rider[]) {
  return tally(riders, (rider) => rider.university ?? NO_UNIVERSITY)
    .map(([name, n]) => ({ name, n, time: leavesFor(time, name) }))
    .sort((a, b) => a.time.localeCompare(b.time) || a.name.localeCompare(b.name));
}
/** "4 male, 2 female"; those without an answer are counted too, so it always adds up. */
export function genders(riders: Rider[]) {
  const of = (gender: string) => riders.filter((rider) => rider.gender === gender).length;
  const [male, female] = [of('male'), of('female')];
  const rest = riders.length - male - female;
  return [`${male} male`, `${female} female`, ...(rest ? [`${rest} not given`] : [])].join(', ');
}

export type Group = { name: string; riders: Rider[]; stops: { name: string; time: string | null; riders: Rider[] }[] };
/** By home area, the biggest area first; for arrivals each with its stops in the order the van reaches them. */
export function groupsOf(day: OfficeDay, trip: Trip): Group[] {
  const names = [...new Set(trip.riders.map((rider) => rider.area))];
  return names
    .map((name) => {
      const riders = trip.riders.filter((rider) => rider.area === name);
      return { name, riders, stops: day.kind === 'arrival' ? stopsOf(trip.time, riders) : [] };
    })
    .sort((a, b) => Number(a.name === OTHER_AREA) - Number(b.name === OTHER_AREA) || b.riders.length - a.riders.length || a.name.localeCompare(b.name));
}
export function stopsOf(time: RideTime, riders: Rider[]) {
  const known = time.stops.map((stop) => ({ name: stop.name, time: stop.time as string | null, riders: riders.filter((rider) => rider.stop === stop.id) }));
  const rest = riders.filter((rider) => !time.stops.some((stop) => stop.id === rider.stop));
  return [...known, { name: 'Stop not on the list', time: null, riders: rest }].filter((stop) => stop.riders.length > 0);
}
/** The van they all have; null when none has one; undefined when they differ. */
export const sharedVan = (riders: Rider[]) => (new Set(riders.map((rider) => rider.van)).size === 1 ? riders[0].van : undefined);

const tally = (riders: Rider[], of: (rider: Rider) => string) => {
  const counts = new Map<string, number>();
  for (const rider of riders) counts.set(of(rider), (counts.get(of(rider)) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b));
};
export const areasIn = (riders: Rider[]) => tally(riders, (rider) => rider.area);

const heading = (day: OfficeDay, time: RideTime) => `${formatClock(time.time)} ${day.kind}`;

/** One trip as text for WhatsApp: each van with its names. */
export function tripText(day: OfficeDay, trip: Trip, vans: Van[]) {
  const names = (riders: Rider[]) => riders.map((rider) => rider.name).join(', ');
  const part = (title: string, riders: Rider[], late = 0) =>
    `${title} (${riders.length}: ${genders(riders)})\n${day.kind === 'departure' && trip.time.gates?.length ? gatesOf(trip.time, riders).map((gate) => `${formatClock(later(gate.time, late))} ${gate.name}: ${names(riders.filter((rider) => (rider.university ?? NO_UNIVERSITY) === gate.name))}`).join('\n') : day.kind === 'arrival' ? stopsOf(trip.time, riders).map((stop) => `${stop.time ? `${formatClock(later(stop.time, late))} ` : ''}${stop.name}: ${names(stop.riders)}`).join('\n') : names(riders)}`;
  return [
    `${heading(day, trip.time)}, ${longDate(day.date)}`,
    ...trip.vans.map((id) => {
      const van = vans.find((item) => item.id === id)!;
      const on = onRoad(day, trip.time.id, id);
      return [part([`Van ${van.number}`, van.type, van.driver].filter(Boolean).join(', '), inVan(trip.riders, id), on?.late), ...(on?.note ? [`Note: ${on.note}`] : [])].join('\n');
    }),
    ...(trip.left.length ? [part('No van yet', trip.left)] : []),
  ].join('\n\n');
}

/** The whole day in numbers: each van, how many, and for which universities. */
export function summaryText(day: OfficeDay, vans: Van[]) {
  const trips = timesFor(day).map((time) => tripOf(day, time, vans)).filter((trip) => trip.riders.length);
  return [
    longDate(day.date),
    ...trips.map((trip) => [
      heading(day, trip.time),
      ...trip.vans.map((id) => {
        const riders = inVan(trip.riders, id);
        return `${vans.find((van) => van.id === id)!.number}: ${riders.length} (${tally(riders, (rider) => rider.university ?? NO_UNIVERSITY).map((pair) => pair.join(' ')).join(', ')}). ${genders(riders)}`;
      }),
      ...(trip.left.length ? [`No van yet: ${trip.left.length}`] : []),
    ].join('\n')),
    `Total: ${day.riders.length} (${genders(day.riders)})`,
  ].join('\n\n');
}

export const isDay = (text: string | undefined, today: string) => text === today || text === addDays(today, 1);
