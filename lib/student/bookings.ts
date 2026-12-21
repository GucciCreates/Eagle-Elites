import { addDays, weekdayOf, weekStartOf, getPakistanDateForWeekday } from '@/lib/date/pakistan';
import { formatTime, type Holiday, type WeeklySchedule } from '@/lib/dashboard/student';
import { feeDayIn } from '@/lib/fees';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { isoWeekday, onWeekday, pickupOpen, type Cutoffs } from '@/lib/schedule-cutoffs';
import { runOptions } from '@/lib/runs/timetable';
import type { Run } from '@/lib/runs/plan';
import type { TimeOption } from '@/lib/time-options';

/**
 * Booking rides for a day, a week, a month or the semester. The database does
 * the booking (book_rides in 20261222000000_longer_bookings.sql); these helpers
 * prepare what is asked, put the answer into words and run the demo.
 */

export type RideKind = 'day' | 'week' | 'month' | 'semester';
/** Both rides of one day. A run id is empty for a plain time from the office's list. */
export type DayPlan = { stop: string; pickup: string; dropoff: string; pickupRun: string; returnRun: string };
/** Times per weekday, 1 = Monday … 7 = Sunday. */
export type WeekPlan = Partial<Record<number, DayPlan>>;
export type BookedRide = WeeklySchedule & { week_start: string; date: string; booking_id?: string | null; by_hand?: boolean };
export type Term = { id: string; university: string; starts_on: string; ends_on: string };
export type TermBreak = Term & { reason: string };
type SavedDay = { pickup_point_id: string | null; morning_run_id: string | null; evening_run_id: string | null; morning: string | null; evening: string | null };
export type RideBooking = { kind: RideKind; starts_on: string; ends_on: string; days: Record<string, SavedDay>; created_at: string };
/** What book_rides answers, for the last look before confirming and after booking. */
export type BookingResult = { from: string; to: string; days: number; first: string | null; last: string | null; off: { date: string; reason: string }[]; changed: string[]; removed: string[]; kept: string[]; closed: string[] };

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Days offered for booking. */
export const RIDE_WEEKDAYS = [1, 2, 3, 4, 5, 6];

/** One spelling for a university, as in the database. */
export const universityKey = (name: string | null | undefined) => (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** The semester a booking from `from` would run to the end of. */
export function semesterFor(terms: Term[], university: string | null | undefined, from: string): Term | null {
  const key = universityKey(university);
  return terms.filter((term) => key && universityKey(term.university) === key && term.ends_on >= from).sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0] ?? null;
}

export function breakOn(breaks: TermBreak[], university: string | null | undefined, date: string): TermBreak | null {
  const key = universityKey(university);
  return breaks.find((item) => key && universityKey(item.university) === key && item.starts_on <= date && item.ends_on >= date) ?? null;
}

const hhmm = (time: string | null | undefined) => (time ? time.slice(0, 5) : '');

/** Adds the calendar date to rows read from weekly_schedules. */
export const withDates = (rows: (WeeklySchedule & { week_start?: string })[]): BookedRide[] =>
  rows
    .map((row) => ({ ...row, week_start: row.week_start ?? '', date: getPakistanDateForWeekday(row.week_start ?? '', row.day_of_week) }))
    .sort((a, b) => a.date.localeCompare(b.date));

export const emptyDay = (stop: string): DayPlan => ({ stop, pickup: '', dropoff: '', pickupRun: '', returnRun: '' });
export const isComplete = (day: DayPlan | undefined): day is DayPlan => Boolean(day && day.stop && day.pickup && day.dropoff);
export const planOfRide = (ride: WeeklySchedule, stop: string): DayPlan => ({
  stop: ride.pickup_point_id ?? stop,
  pickup: hhmm(ride.arrival_time),
  dropoff: hhmm(ride.departure_time),
  pickupRun: ride.morning_run_id ?? '',
  returnRun: ride.evening_run_id ?? '',
});
export const sameDay = (a: DayPlan, b: DayPlan) => a.stop === b.stop && a.pickup === b.pickup && a.dropoff === b.dropoff && a.pickupRun === b.pickupRun && a.returnRun === b.returnRun;

/** The times to start from: what is booked ahead, else the last booking, else the last week ridden. */
export function usualWeek(rides: BookedRide[], booking: RideBooking | null, today: string, stop: string): WeekPlan {
  const plan: WeekPlan = {};
  const ahead = rides.filter((ride) => ride.date >= today);
  // Days changed one by one only count when nothing else is booked that weekday.
  for (const ride of [...ahead.filter((item) => !item.by_hand), ...ahead.filter((item) => item.by_hand)]) plan[isoWeekday(ride.date)] ??= planOfRide(ride, stop);
  if (Object.keys(plan).length) return plan;
  if (booking && Object.keys(booking.days).length) {
    for (const [key, day] of Object.entries(booking.days))
      plan[Number(key)] = { stop: day.pickup_point_id ?? stop, pickup: hhmm(day.morning), dropoff: hhmm(day.evening), pickupRun: day.morning_run_id ?? '', returnRun: day.evening_run_id ?? '' };
    return plan;
  }
  const lastWeek = rides.at(-1)?.week_start;
  for (const ride of rides.filter((item) => item.week_start === lastWeek)) plan[isoWeekday(ride.date)] = planOfRide(ride, stop);
  return plan;
}

/** What book_rides and change_rides take for one weekday. */
export const dayPayload = (day: DayPlan): SavedDay => ({
  pickup_point_id: day.stop || null,
  morning_run_id: day.pickupRun || null,
  evening_run_id: day.returnRun || null,
  morning: day.pickupRun ? null : day.pickup || null,
  evening: day.returnRun ? null : day.dropoff || null,
});
export const weekPayload = (plan: WeekPlan) => Object.fromEntries(Object.entries(plan).flatMap(([key, day]) => (day ? [[key, dayPayload(day)]] : [])));

export type RideLists = { runs: Run[]; campusId: string | null; times: { arrival: TimeOption[]; departure: TimeOption[] } };

/** The same times on another date, leaving out a ride that isn't offered that day. */
export function fitPlan(day: DayPlan, date: string, lists: RideLists): DayPlan {
  const leg = (name: TripLeg, run: string, time: string) => {
    if (run) {
      const option = runOptions(lists.runs, name, date, day.stop, lists.campusId).find((item) => item.run.id === run);
      return option ? { run, time: option.time } : { run: '', time: '' };
    }
    const options = name === 'morning' ? lists.times.arrival : lists.times.departure;
    const offered = !options.length || onWeekday(options, date).some((option) => hhmm(option.time_value) === time);
    return { run: '', time: offered ? time : '' };
  };
  const pickup = leg('morning', day.pickupRun, day.pickup);
  const dropoff = leg('evening', day.returnRun, day.dropoff);
  return { stop: day.stop, pickup: pickup.time, pickupRun: pickup.run, dropoff: dropoff.time, returnRun: dropoff.run };
}

/* ------------------------------------------------------------------- dates */

/** The first day still open for booking: tomorrow, or the day after once pickups have closed. */
export function firstOpenDay(today: string, time: string, cutoffs: Cutoffs, firstRide?: string | null) {
  const tomorrow = addDays(today, 1);
  const candidate = pickupOpen(tomorrow, `${today} ${time}`, cutoffs) ? tomorrow : addDays(today, 2);
  // Skip Sunday (non-riding day) so Saturday bookings open on Monday instead of failing.
  const open = isoWeekday(candidate) === 7 ? addDays(candidate, 1) : candidate;
  return firstRide && firstRide > open ? firstRide : open;
}

/** One month from a day: 15 January to 14 February. */
export const monthEnd = (from: string) => addDays(feeDayIn(from, addDays(`${from.slice(0, 7)}-28`, 7)), -1);

/** First and last day a booking covers; null for a semester the office hasn't set. */
export function bookingRange(kind: RideKind, from: string, semester: Term | null): { from: string; to: string } | null {
  if (kind === 'day') return { from, to: from };
  if (kind === 'week') return { from, to: addDays(weekStartOf(from), 6) };
  if (kind === 'month') return { from, to: monthEnd(from) };
  return semester ? { from: from > semester.starts_on ? from : semester.starts_on, to: semester.ends_on } : null;
}

/** A month as weeks of dates, Monday first; null outside the month. */
export function monthGrid(month: string): (string | null)[][] {
  const first = `${month.slice(0, 7)}-01`;
  const weeks: (string | null)[][] = [];
  for (let start = weekStartOf(first); start.slice(0, 7) <= first.slice(0, 7); start = addDays(start, 7))
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(start, index)).map((date) => (date.slice(0, 7) === first.slice(0, 7) ? date : null)));
  return weeks;
}
export const addMonths = (month: string, count: number) => {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1 + count, 1)).toISOString().slice(0, 10);
};

/* ------------------------------------------------------------------- words */

const part = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
/** "Mon 14 Dec" */
export const dayLabel = (iso: string) => `${part(iso, { weekday: 'short' })} ${part(iso, { day: 'numeric' })} ${part(iso, { month: 'short' })}`;
/** "14 Dec" */
export const shortDay = (iso: string) => `${part(iso, { day: 'numeric' })} ${part(iso, { month: 'short' })}`;
export const monthName = (iso: string) => part(iso, { month: 'long', year: 'numeric' });

/** [1,2,3,4] is "Mon to Thu"; [1,3] is "Mon, Wed". */
export function daysText(weekdays: number[]): string {
  const name = (weekday: number) => WEEKDAY_NAMES[weekday - 1].slice(0, 3);
  const runs: number[][] = [];
  for (const weekday of [...new Set(weekdays)].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && last.at(-1) === weekday - 1) last.push(weekday);
    else runs.push([weekday]);
  }
  return runs.flatMap((run) => (run.length > 2 ? [`${name(run[0])} to ${name(run.at(-1)!)}`] : run.map(name))).join(', ');
}

/** "Mon to Thu 7:10 AM, Fri 9:00 AM": a week's times, with days of the same time joined. */
export function weekLine(rides: { weekday: number; time: string }[]): string {
  const byTime = new Map<string, number[]>();
  for (const ride of [...rides].sort((a, b) => a.weekday - b.weekday)) byTime.set(hhmm(ride.time), [...(byTime.get(hhmm(ride.time)) ?? []), ride.weekday]);
  return [...byTime].map(([time, weekdays]) => `${daysText(weekdays)} ${formatTime(time)}`).join(', ');
}

/** Saturday's message: next week's rides, the weekdays without one, and a booking that ends. */
export function nextWeekText(rides: { date: string; morning: string }[], lastRide: string | null, weekStart: string): string {
  const line = weekLine(rides.map((ride) => ({ weekday: isoWeekday(ride.date), time: ride.morning })));
  const free = [1, 2, 3, 4, 5].filter((weekday) => !rides.some((ride) => isoWeekday(ride.date) === weekday));
  const ends = lastRide && lastRide <= addDays(weekStart, 6) ? ` Your booking ends on ${dayLabel(lastRide)}.` : '';
  return `${line}${free.length ? `, ${daysText(free)} off` : ''}.${ends}`;
}

/** Days left out of a booking, joined per reason: "Winter break: 22 Dec to 2 Jan". */
export function offGroups(off: BookingResult['off']): { reason: string; text: string; days: number }[] {
  const groups: { reason: string; from: string; to: string; days: number }[] = [];
  for (const day of [...off].sort((a, b) => a.date.localeCompare(b.date))) {
    // Days within a week of each other are the same break: weekends and days not booked sit between.
    const last = groups.findLast((group) => group.reason === day.reason && addDays(group.to, 7) >= day.date);
    if (last && day.reason !== 'Not riding') Object.assign(last, { to: day.date, days: last.days + 1 });
    else groups.push({ reason: day.reason, from: day.date, to: day.date, days: 1 });
  }
  return groups.map(({ reason, from, to, days }) => ({ reason, days, text: from === to ? dayLabel(from) : `${shortDay(from)} to ${shortDay(to)}` }));
}

/* -------------------------------------------------------------------- demo */

/** book_rides, worked out on the phone for the demo. */
export function bookLocally(input: {
  kind: RideKind;
  from: string;
  plan: WeekPlan;
  rides: BookedRide[];
  semester: Term | null;
  replaceChanged: boolean;
  isOpen: (date: string) => boolean;
  offReason: (date: string) => string | null;
  stopName: (id: string) => string;
}): { result: BookingResult; rides: BookedRide[] } | { error: string } {
  const range = bookingRange(input.kind, input.from, input.semester);
  if (!range) return { error: 'The office has not set your semester dates yet. Book a month for now.' };
  const result: BookingResult = { ...range, days: 0, first: null, last: null, off: [], changed: [], removed: [], kept: [], closed: [] };
  const byDate = new Map(input.rides.map((ride) => [ride.date, ride]));
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    const day = input.plan[isoWeekday(date)];
    const old = byDate.get(date);
    if (!day && !old) continue;
    if (!input.isOpen(date)) {
      if (input.kind === 'day') return { error: 'Pickup for this day has closed.' };
      result.closed.push(date);
      continue;
    }
    const same = Boolean(day && old && sameDay(planOfRide(old, day.stop), day));
    const reason = input.offReason(date);
    if (old?.by_hand && !same && !input.replaceChanged && input.kind !== 'day') {
      result.kept.push(date);
      if (!reason) result.days += 1;
      continue;
    }
    if (!day) {
      if (!reason) result.removed.push(date);
      byDate.delete(date);
      continue;
    }
    if (reason) result.off.push({ date, reason });
    else {
      result.days += 1;
      result.first ??= date;
      result.last = date;
      if (old && !same) result.changed.push(date);
    }
    byDate.set(date, {
      id: `demo-${date}`,
      week_start: weekStartOf(date),
      date,
      day_of_week: weekdayOf(date),
      arrival_time: day.pickup,
      departure_time: day.dropoff,
      change_count: 0,
      last_changed_at: new Date().toISOString(),
      pickup_point_id: day.stop,
      pickup_points: { name: input.stopName(day.stop) },
      morning_run_id: day.pickupRun || null,
      evening_run_id: day.returnRun || null,
      by_hand: input.kind === 'day',
    });
  }
  if (!result.days && !result.off.length) return { error: 'There are no days left to book in that time.' };
  return { result, rides: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

export const holidayOn = (holidays: Holiday[], date: string) => holidays.find((holiday) => holiday.date === date) ?? null;
