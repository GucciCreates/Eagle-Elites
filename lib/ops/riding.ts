import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, weekdayOf, weekStartOf } from '@/lib/date/pakistan';
import { formatTime } from '@/lib/dashboard/student';

/**
 * What the office and the weekend reminders ask about bookings: who booked but
 * doesn't come, who has nothing booked, and which vans are too full. The
 * database works them out (20261222000000_longer_bookings.sql).
 */

/** A student flagged for booking and not coming. `streak` counts missed days since the last ride. */
export type MissedRider = {
  id: string;
  name: string | null;
  phone: string | null;
  university: string | null;
  streak: number;
  absent: number;
  recorded: number;
  last_rode: string | null;
  /** Days still booked after today. */
  ahead: number;
  /** Their answer to "Still riding?". */
  answer: 'yes' | 'no' | null;
  answered_on: string | null;
  /** The app still has to ask them. */
  ask: boolean;
};

/** One student's week. "away": paused, on a break, skipping, or past the semester. */
export type WeekRider = {
  id: string;
  name: string | null;
  phone: string | null;
  university: string | null;
  state: 'booked' | 'empty' | 'away';
  rides: { date: string; morning: string; evening: string }[];
  last_ride: string | null;
};

/** A van run with more bookings than seats. */
export type FullRun = { date: string; run_id: string; name: string; leg: 'morning' | 'evening'; booked: number; seats: number; time: string | null };

/** Missed days in a row that raise the flag and make the app ask. */
export const MISSED_IN_A_ROW = 3;

type Answer<T> = { data: T[]; error: string | null };
const ask = async <T>(supabase: SupabaseClient, name: string, args?: Record<string, unknown>): Promise<Answer<T>> => {
  const { data, error } = await supabase.rpc(name, args);
  return { data: Array.isArray(data) ? (data as T[]) : [], error: error ? error.message : null };
};
export const fetchMissedRiders = (supabase: SupabaseClient) => ask<MissedRider>(supabase, 'missed_riders');
export const fetchWeek = (supabase: SupabaseClient, week: string) => ask<WeekRider>(supabase, 'week_outlook', { p_week: week });
export const fetchFullRuns = (supabase: SupabaseClient, from: string, to: string) => ask<FullRun>(supabase, 'full_runs', { p_from: from, p_to: to });

/** "Missed the last 4 booked days" or "Missed 5 of 9 booked days" */
export const missedText = (rider: Pick<MissedRider, 'streak' | 'absent' | 'recorded'>) =>
  rider.streak >= MISSED_IN_A_ROW ? `Missed the last ${rider.streak} booked days` : `Missed ${rider.absent} of ${rider.recorded} booked days`;

/** "Monday 7:10 AM: 34 booked, 28 seats" */
export const fullRunText = (run: Pick<FullRun, 'date' | 'time' | 'booked' | 'seats'>) =>
  `${weekdayOf(run.date)}${run.time ? ` ${formatTime(run.time)}` : ''}: ${run.booked} booked, ${run.seats} seats`;

/**
 * The week whose "not booked" list the office should act on now: next week
 * once Monday's pickups have closed on Sunday evening, then that week through
 * Monday. Null the rest of the time, when students can still book by themselves.
 */
export function notBookedWeek(today: string, time: string, pickupCutoff: string): string | null {
  const weekday = weekdayOf(today);
  if (weekday === 'Sunday') return time >= pickupCutoff ? addDays(today, 1) : null;
  return weekday === 'Monday' ? weekStartOf(today) : null;
}
