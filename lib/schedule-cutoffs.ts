/**
 * When a day's pickup and return times stop being changeable. Mirrors the
 * database (schedule_time_closes_at in 20261207000000_daily_time_rules.sql):
 *   - pickup: the day before, at `pickup_cutoff`;
 *   - return: that day at `return_cutoff`, or at `late_return_cutoff` for
 *     return times from `late_return_from` onward.
 * Times are Pakistan local "HH:MM"; dates are "YYYY-MM-DD".
 */
import { addDays } from '@/lib/date/pakistan';
import { formatClock, type OperationsSettings } from '@/lib/settings/operations';

export type Cutoffs = Pick<OperationsSettings, 'pickup_cutoff' | 'return_cutoff' | 'late_return_cutoff' | 'late_return_from'>;
/** A moment in Pakistan time, comparable as a string: "YYYY-MM-DD HH:MM". */
export type Moment = string;

const hhmm = (value: string | null | undefined) => (value ? value.slice(0, 5) : '');

export function pickupClosesAt(date: string, cutoffs: Cutoffs): Moment {
  return `${addDays(date, -1)} ${cutoffs.pickup_cutoff}`;
}

export function returnClosesAt(date: string, time: string | null | undefined, cutoffs: Cutoffs): Moment {
  const late = Boolean(time) && hhmm(time) >= cutoffs.late_return_from;
  return `${date} ${late ? cutoffs.late_return_cutoff : cutoffs.return_cutoff}`;
}

/** Whether the pickup (and stop) for that date can still be set or changed. */
export function pickupOpen(date: string, now: Moment, cutoffs: Cutoffs) {
  return now < pickupClosesAt(date, cutoffs);
}

/**
 * Whether the return can move from `current` to `next`. Both must still be
 * open: after 10 AM you can't move to or from an early return.
 */
export function returnOpen(date: string, now: Moment, cutoffs: Cutoffs, current: string | null | undefined, next?: string | null) {
  if (current && now >= returnClosesAt(date, current, cutoffs)) return false;
  if (next !== undefined && next !== null && next !== '' && now >= returnClosesAt(date, next, cutoffs)) return false;
  if (!current && (next === undefined || next === null || next === '')) {
    // Is any return still open today? The late cutoff is the last one.
    return now < `${date} ${maxClock(cutoffs.return_cutoff, cutoffs.late_return_cutoff)}`;
  }
  return true;
}

/** Return options a student can still move to (later times stay open longer). */
export function openReturnTimes<T extends { time_value: string }>(options: T[], date: string, now: Moment, cutoffs: Cutoffs) {
  return options.filter((option) => now < returnClosesAt(date, option.time_value, cutoffs));
}

const maxClock = (a: string, b: string) => (a > b ? a : b);

/** Plain words for students, e.g. "Pickup closes 9:00 PM the day before · Return closes 10:00 AM (1:20 PM for 2:00 PM and later)". */
export function cutoffSummary(cutoffs: Cutoffs) {
  return {
    pickup: `Pickup times close at ${formatClock(cutoffs.pickup_cutoff)} the day before.`,
    return: `Return times close at ${formatClock(cutoffs.return_cutoff)} on the day (${formatClock(cutoffs.late_return_cutoff)} for returns from ${formatClock(cutoffs.late_return_from)}).`,
  };
}

/** ISO weekday, 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Options that run on that date's weekday (no weekdays set = every day). */
export function onWeekday<T extends { weekdays?: number[] | null }>(options: T[], date: string) {
  const dow = isoWeekday(date);
  return options.filter((option) => !option.weekdays || option.weekdays.length === 0 || option.weekdays.includes(dow));
}
