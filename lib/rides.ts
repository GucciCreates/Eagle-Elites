import { addDays, weekStartOf } from '@/lib/date/pakistan';

/**
 * A student's rides. The office sets the times; a student picks an arrival
 * (with a stop) and a departure for each weekday, and can change single days.
 * The deadlines here only decide what the screen offers: the database checks
 * them again (20270101000000_student_rides.sql).
 */
export type Kind = 'arrival' | 'departure';
/** `area` groups stops on one home route; null when the stop isn't on one. */
export type RideStop = { id: string; name: string; /** Without its subsector; only for the office. */ plain?: string; area: string | null; /** When the van is there, "06:40". */ time: string };
export type RideTime = { id: string; kind: Kind; /** "08:30" */ time: string; active: boolean; stops: RideStop[]; /** A departure's own closing time; without one the office's usual one counts. */ closes?: string | null;
  /** Which plan a departure belongs to; none = the Regular ones. */ plan?: string | null;
  /** When it leaves each university; none = everyone at `time`. For a student `time` is already their own. */ gates?: Gate[];
  /** False when it isn't for this student's university. */ mine?: boolean };
export type Gate = { university: string; time: string };
/** The van the office sent this student for one ride. */
export type MyVan = { number: string; type: string; driver: string | null; phone: string | null; road: string | null; late: number; /** What the office wrote for this van. */ note?: string | null };
/** Null means not coming. A stop goes with an arrival, never alone. */
export type Choice = { arrival: string | null; stop: string | null; departure: string | null };
export type RideSettings = { arrival_cutoff: string; departure_cutoff: string; /** Weekdays with rides, 1 = Monday. */ days: number[] };
export type RideData = {
  settings: RideSettings;
  times: RideTime[];
  /** By weekday, 1 = Monday. A missing day hasn't been chosen yet. */
  week: Map<number, Choice>;
  /** Days that differ from the usual week. */
  days: Map<string, Choice>;
  holidays: Map<string, string>;
  /** Departures that don't go on a date, and the one their students take instead: "2026-12-22|id" → id. */
  moved?: Map<string, string>;
  /** "2026-12-22|id of the time" → van. */
  vans?: Map<string, MyVan>;
  /** Dates with other departures than the regular ones. */
  plans?: Map<string, { id: string; name: string }>;
};
/** Pakistan date and time, "2026-12-22" and "14:30". */
export type Now = { date: string; time: string };

export const DEFAULT_RIDE_SETTINGS: RideSettings = { arrival_cutoff: '17:00', departure_cutoff: '10:00', days: [1, 2, 3, 4, 5] };
/** How far ahead a day can be changed; the database has the same limit. */
export const DAYS_AHEAD = 120;
export const NOT_COMING: Choice = { arrival: null, stop: null, departure: null };

const KINDS: Kind[] = ['arrival', 'departure'];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseRideSettings(value: unknown): RideSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const clock = (key: 'arrival_cutoff' | 'departure_cutoff') => (typeof v[key] === 'string' && CLOCK.test(v[key]) ? v[key] : DEFAULT_RIDE_SETTINGS[key]);
  const days = Array.isArray(v.days) ? v.days.filter((day): day is number => Number.isInteger(day) && day >= 1 && day <= 7) : DEFAULT_RIDE_SETTINGS.days;
  return { arrival_cutoff: clock('arrival_cutoff'), departure_cutoff: clock('departure_cutoff'), days: [...new Set(days)].sort() };
}

/** 1 = Monday … 7 = Sunday. */
export const weekdayNumber = (date: string) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
export const isRideDay = (data: RideData, date: string) => data.settings.days.includes(weekdayNumber(date)) && !data.holidays.has(date);
export const sameChoice = (a: Choice, b: Choice) => a.arrival === b.arrival && a.stop === b.stop && a.departure === b.departure;
export const isAway = (choice: Choice) => !choice.arrival && !choice.departure;

/** What can be picked. An arrival counts once the office has given it stops. */
export const timesOf = (data: RideData, kind: Kind, date?: string) =>
  data.times.filter((time) => time.kind === kind && time.active && (kind === 'arrival' ? time.stops.length > 0 : time.mine !== false && inPlan(data, time, date)));
/** Whether a time runs on a date; without a date, in a usual week. */
export const inPlan = (data: RideData, time: RideTime | undefined, date?: string) => time?.kind !== 'departure' || (time.plan ?? null) === ((date && data.plans?.get(date)?.id) || null);
export const timeById = (data: RideData, id: string | null) => data.times.find((time) => time.id === id);
export const stopOf = (data: RideData, choice: Choice) => timeById(data, choice.arrival)?.stops.find((stop) => stop.id === choice.stop);

/** What the student does on a date; null when that weekday hasn't been chosen. */
export function choiceOn(data: RideData, date: string): Choice | null {
  const choice = data.days.get(date) ?? data.week.get(weekdayNumber(date)) ?? null;
  const departure = choice && movedFrom(data, date);
  const moved = departure && data.moved?.get(`${date}|${departure}`);
  return choice && departure !== choice.departure || moved ? { ...choice!, departure: moved || departure } : choice;
}
/** What they picked for a date, before a cancelled departure moves them. A time of another plan gives way to the usual one if that runs. */
export function movedFrom(data: RideData, date: string) {
  const usual = data.week.get(weekdayNumber(date))?.departure ?? null;
  const day = data.days.get(date);
  if (!day) return usual;
  return day.departure && usual && !inPlan(data, timeById(data, day.departure), date) && inPlan(data, timeById(data, usual), date) ? usual : day.departure;
}
/** Whether the office still offers what was picked. If not, the student picks again. */
export const offered = (data: RideData, time: RideTime | undefined, date?: string) => Boolean(time?.active && time.mine !== false && inPlan(data, time, date));
export const vanOn = (data: RideData, date: string, timeId: string | null) => (timeId ? data.vans?.get(`${date}|${timeId}`) : undefined);

/** The student's own stop if this arrival has it, otherwise the one already picked, otherwise none. */
export function stopFor(data: RideData, arrival: string | null, home: string | null, picked: string | null = null) {
  const stops = timeById(data, arrival)?.stops ?? [];
  return [home, picked].find((id) => id && stops.some((stop) => stop.id === id)) ?? null;
}

/** An arrival with one of its stops, and a departure, all still offered by the office. */
export function isValid(data: RideData, choice: Choice, date?: string) {
  const arrival = timeById(data, choice.arrival);
  const departure = timeById(data, choice.departure);
  return (!choice.arrival || Boolean(arrival?.active && stopOf(data, choice))) && (!choice.departure || offered(data, departure, date));
}

/** Arrivals close the day before, departures on the day: at their own closing time, or the usual one. */
export function closesAt(settings: RideSettings, kind: Kind, date: string, time?: RideTime): Now {
  return kind === 'arrival' ? { date: addDays(date, -1), time: settings.arrival_cutoff } : { date, time: time?.closes ?? settings.departure_cutoff };
}

export const reached = (now: Now, at: Now) => `${now.date}T${now.time}` >= `${at.date}T${at.time}`;

/** What can still be picked for a date: not closed, and not cancelled that day. */
export const openTimes = (data: RideData, kind: Kind, date: string, now: Now) =>
  timesOf(data, kind, date).filter((time) => !reached(now, closesAt(data.settings, kind, date, time)) && !data.moved?.has(`${date}|${time.id}`));

/**
 * open: any time can be picked. closed: only "not coming" is left.
 * gone: the ride itself has passed, or there was none and it's too late to pick one.
 */
export function legState(data: RideData, kind: Kind, date: string, now: Now): 'open' | 'closed' | 'gone' {
  const picked = timeById(data, choiceOn(data, date)?.[kind] ?? null);
  // A time this date doesn't have is the same as none.
  const current = inPlan(data, picked, date) ? picked : undefined;
  if (current ? !reached(now, closesAt(data.settings, kind, date, current)) : openTimes(data, kind, date, now).length > 0 || !reached(now, closesAt(data.settings, kind, date))) return 'open';
  const time = current?.time;
  return time && !reached(now, { date, time }) ? 'closed' : 'gone';
}

/** The day the main card shows: today while a ride is still to come, then the next day with rides. */
export function nextRideDay(data: RideData, now: Now, startsOn: string | null): string | null {
  for (let ahead = 0; ahead <= 60; ahead += 1) {
    const date = addDays(now.date, ahead);
    if (!isRideDay(data, date) || (startsOn && date < startsOn)) continue;
    if (ahead > 0) return date;
    const choice = choiceOn(data, date);
    if (choice && KINDS.some((kind) => choice[kind] && legState(data, kind, date, now) !== 'gone')) return date;
  }
  return null;
}

/** The day the Departure page starts on: the first whose ride home hasn't gone. */
export function nextDepartureDay(data: RideData, now: Now, startsOn: string | null): string | null {
  for (let ahead = 0; ahead <= 60; ahead += 1) {
    const date = addDays(now.date, ahead);
    if (isRideDay(data, date) && !(startsOn && date < startsOn) && legState(data, 'departure', date, now) !== 'gone') return date;
  }
  return null;
}

/** The dates with rides in the week of `date`, holidays included. */
export const rideWeek = (settings: RideSettings, date: string) => settings.days.map((day) => addDays(weekStartOf(date), day - 1));

export const nth = (index: number) => `${index + 1}${['st', 'nd', 'rd'][index] ?? 'th'}`;

const format = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
export const weekdayName = (date: string, style: 'long' | 'short' = 'long') => format(date, { weekday: style });
/** "Tuesday 22 December" */
export const longDate = (date: string) => format(date, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
/** "22 Dec" */
export const shortDate = (date: string) => format(date, { day: 'numeric', month: 'short' });
/** "today", "tomorrow", or the weekday with its date. */
export function dayWord(date: string, today: string) {
  if (date === today) return 'today';
  if (date === addDays(today, 1)) return 'tomorrow';
  if (date === addDays(today, -1)) return 'yesterday';
  return `${weekdayName(date, 'short')} ${shortDate(date)}`;
}

/** What is picked on screen. Undefined = not answered yet, null = not coming. */
export type Draft = { arrival: string | null | undefined; stop: string | null; departure: string | null | undefined };

/** The day as it is now, asking again for anything the office no longer offers. */
export function draftFor(data: RideData, date: string, now: Now): Draft {
  const choice = choiceOn(data, date);
  const leg = (kind: Kind) => {
    const id = choice?.[kind];
    return legState(data, kind, date, now) === 'open' && id !== null && !timesOf(data, kind, date).some((time) => time.id === id) ? undefined : (id ?? null);
  };
  const closed = legState(data, 'arrival', date, now) !== 'open';
  return { arrival: leg('arrival'), stop: choice && (closed || stopOf(data, choice)) ? choice.stop : null, departure: leg('departure') };
}

/** The first thing still to be picked. */
export function missingFrom(draft: Draft): 'arrival' | 'stop' | 'departure' | null {
  if (draft.arrival === undefined) return 'arrival';
  if (draft.arrival && !draft.stop) return 'stop';
  return draft.departure === undefined ? 'departure' : null;
}

export const toChoice = (draft: Draft): Choice => ({ arrival: draft.arrival ?? null, stop: draft.arrival ? draft.stop : null, departure: draft.departure ?? null });

/** For "Every Tuesday": a part that has closed for this date, and wasn't touched, stays as it usually is. */
export function everyWeek(data: RideData, date: string, choice: Choice, now: Now): Choice {
  const current = choiceOn(data, date) ?? NOT_COMING;
  const usual = data.week.get(weekdayNumber(date)) ?? NOT_COMING;
  // A cancelled departure moves this one day only, never the usual week.
  const moved = choiceOn(data, date)?.departure !== (data.days.get(date) ?? data.week.get(weekdayNumber(date)))?.departure;
  const keep = (kind: Kind) => (legState(data, kind, date, now) !== 'open' || (kind === 'departure' && moved)) && choice[kind] === current[kind];
  const arrival = keep('arrival') ? usual : choice;
  return { arrival: arrival.arrival, stop: arrival.stop, departure: (keep('departure') ? usual : choice).departure };
}

/** Not coming, for every ride of the day that hasn't left. */
export function withoutRides(data: RideData, date: string, now: Now): Choice {
  const current = choiceOn(data, date) ?? NOT_COMING;
  const left = (kind: Kind) => legState(data, kind, date, now) === 'gone';
  return { ...(left('arrival') ? { arrival: current.arrival, stop: current.stop } : { arrival: null, stop: null }), departure: left('departure') ? current.departure : null };
}

/** Whether a change to one day can be taken back: the old times must still be offered and open. */
export function canUndo(data: RideData, date: string, before: Choice, after: Choice, now: Now) {
  const changed = { arrival: before.arrival !== after.arrival || before.stop !== after.stop, departure: before.departure !== after.departure };
  return isValid(data, before, date) && KINDS.every((kind) => !changed[kind] || legState(data, kind, date, now) === 'open');
}
