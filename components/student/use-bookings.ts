'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, getPakistanDate, getPakistanTime, weekdayOf, weekStartOf } from '@/lib/date/pakistan';
import { fromScheduleRows, type Holiday, type PickupPoint, type Profile, type WeeklyScheduleRow } from '@/lib/dashboard/student';
import { isoWeekday, pickupOpen } from '@/lib/schedule-cutoffs';
import type { DaysOff } from '@/components/student/use-days-off';
import type { BookAnswer, BookRequest } from '@/components/student/booking-flow';
import { bookLocally, breakOn, dayPayload, holidayOn, semesterFor, weekPayload, withDates, type BookedRide, type DayPlan, type RideBooking, type Term, type TermBreak } from '@/lib/student/bookings';

export type Done = { ok: true } | { ok: false; error: string };
type DbError = { message: string; code?: string };

/** Every booked day from four weeks back, for the calendar and for last week's times. */
export const rideQuery = (supabase: SupabaseClient, studentId: string, today: string) =>
  supabase
    .from('weekly_schedules')
    .select('*, pickup_points(name)')
    .eq('student_id', studentId)
    .gte('week_start', addDays(weekStartOf(today), -28))
    .order('week_start')
    .limit(900);
export const toRides = (rows: unknown) => withDates(fromScheduleRows((rows ?? []) as WeeklyScheduleRow[]));

const missing = (message: string) => /does not exist|schema cache|could not find/i.test(message);
/** Booking rules answer in words written for students; anything else is a fault on our side. */
export function bookingError(error: DbError): string {
  if (missing(error.message)) return 'Booking for longer needs a quick update on our side. For now, tap a day in the calendar.';
  if (/does not (run that day|serve your stop|go to your campus)/.test(error.message)) return `${error.message.replace(/\.$/, '')}. Please pick another time.`;
  if (/not an available option/.test(error.message)) return 'That time isn’t offered on this day. Please pick another.';
  if (error.code === '23514' || error.code === '42501' || /closed|first riding day/i.test(error.message)) return error.message;
  return 'Could not save. Check your connection and try again.';
}

/**
 * The student's booked rides, and the semester and break dates around them.
 * One day is saved straight to the timetable; longer bookings go through the
 * database's booking functions (missing until migration 20261222000000).
 */
export function useBookings({
  supabase,
  demo,
  profile,
  rides,
  onRides,
  daysOff,
  holidays,
  pickupPoints,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  profile: Profile | null;
  rides: BookedRide[];
  onRides: (rides: BookedRide[]) => void;
  daysOff: DaysOff;
  holidays: Holiday[];
  pickupPoints: PickupPoint[];
}) {
  const [today] = useState(() => getPakistanDate());
  const studentId = profile?.id ?? null;
  const university = profile?.institution ?? null;
  /** null while loading; false before the database update that adds longer bookings. */
  const [ready, setReady] = useState<boolean | null>(demo ? true : null);
  const [terms, setTerms] = useState<Term[]>([]);
  const [breaks, setBreaks] = useState<TermBreak[]>([]);
  const [last, setLast] = useState<RideBooking | null>(null);

  useEffect(() => {
    if (demo || !studentId) return;
    let live = true;
    void Promise.all([
      supabase.from('ride_bookings').select('kind, starts_on, ends_on, days, created_at').eq('student_id', studentId).order('created_at', { ascending: false }).limit(1),
      supabase.from('semesters').select('id, university, starts_on, ends_on').gte('ends_on', today).limit(200),
      supabase.from('term_breaks').select('id, university, starts_on, ends_on, reason').gte('ends_on', today).limit(200),
    ]).then(([booking, semesters, termBreaks]) => {
      if (!live) return;
      setReady(!booking.error);
      setLast(((booking.data ?? [])[0] as RideBooking | undefined) ?? null);
      setTerms((semesters.data ?? []) as Term[]);
      setBreaks((termBreaks.data ?? []) as TermBreak[]);
    });
    return () => {
      live = false;
    };
  }, [demo, studentId, supabase, today]);

  const demoTerm: Term | null = demo && university ? { id: 'demo-term', university, starts_on: addDays(today, -60), ends_on: addDays(today, 95) } : null;
  const semesterOn = (from: string) => (demoTerm ? demoTerm : semesterFor(terms, university, from));
  // A university's break is for its students; staff keep riding.
  const termBreakOn = useCallback((date: string) => (profile?.user_type === 'faculty' ? null : breakOn(breaks, university, date)), [breaks, profile?.user_type, university]);
  /** No service that day, for everyone or for this university. */
  const closedOn = (date: string) => holidayOn(holidays, date)?.reason ?? termBreakOn(date)?.reason ?? null;

  const reload = async (): Promise<BookedRide[]> => {
    if (demo || !studentId) return rides;
    const { data, error } = await rideQuery(supabase, studentId, today);
    if (error) return rides;
    const next = toRides(data);
    onRides(next);
    return next;
  };

  const local = (request: BookRequest, save: boolean): BookAnswer => {
    const answer = bookLocally({
      ...request,
      rides,
      semester: semesterOn(request.from),
      isOpen: (date) => pickupOpen(date, `${today} ${getPakistanTime()}`, daysOff.cutoffs),
      offReason: (date) => closedOn(date) ?? (daysOff.pausedOn(date) ? 'Rides paused' : daysOff.skips.has(date) ? 'Not riding' : null),
      stopName: (id) => pickupPoints.find((point) => point.id === id)?.name ?? '',
    });
    if ('error' in answer) return { ok: false, error: answer.error };
    if (save) onRides(answer.rides);
    return { ok: true, result: answer.result };
  };
  const ask = async (request: BookRequest, save: boolean): Promise<BookAnswer> => {
    if (demo) return local(request, save);
    const { data, error } = await supabase.rpc('book_rides', { p_kind: request.kind, p_from: request.from, p_days: weekPayload(request.plan), p_preview: !save, p_replace_changed: request.replaceChanged });
    if (error) return { ok: false, error: bookingError(error) };
    if (save) {
      await reload();
      setReady(true);
    }
    return { ok: true, result: data };
  };

  /** Saves one date. Only what changed is sent: the pickup closes the evening before, the return later. */
  const saveDay = async (date: string, day: DayPlan, saved: BookedRide | null): Promise<Done> => {
    if (demo) {
      const name = pickupPoints.find((point) => point.id === day.stop)?.name ?? '';
      const row: BookedRide = {
        id: `demo-${date}`,
        week_start: weekStartOf(date),
        date,
        day_of_week: weekdayOf(date),
        arrival_time: day.pickup,
        departure_time: day.dropoff,
        change_count: 0,
        last_changed_at: new Date().toISOString(),
        pickup_point_id: day.stop,
        pickup_points: { name },
        morning_run_id: day.pickupRun || null,
        evening_run_id: day.returnRun || null,
        by_hand: true,
      };
      onRides([...rides.filter((ride) => ride.date !== date), row].sort((a, b) => a.date.localeCompare(b.date)));
      return { ok: true };
    }
    const key = { student_id: studentId, week_start: weekStartOf(date), day_of_week: weekdayOf(date) };
    // A run sets its own time; a plain time lets go of the run picked before.
    const morning = day.pickupRun ? { morning_run_id: day.pickupRun } : { morning_departure: day.pickup, ...(saved?.morning_run_id ? { morning_run_id: null } : {}) };
    const evening = day.returnRun ? { evening_run_id: day.returnRun } : { evening_departure: day.dropoff, ...(saved?.evening_run_id ? { evening_run_id: null } : {}) };
    const select = '*, pickup_points(name)';
    let result;
    if (saved) {
      const newStop = day.stop !== (saved.pickup_point_id ?? day.stop);
      const newPickup = day.pickupRun !== (saved.morning_run_id ?? '') || (!day.pickupRun && day.pickup !== saved.arrival_time);
      const newReturn = day.returnRun !== (saved.evening_run_id ?? '') || (!day.returnRun && day.dropoff !== saved.departure_time);
      const patch = { ...(newStop ? { pickup_point_id: day.stop } : {}), ...(newPickup ? morning : {}), ...(newReturn ? evening : {}) };
      if (!Object.keys(patch).length) return { ok: true };
      result = await supabase.from('weekly_schedules').update(patch).match(key).select(select).single();
    } else {
      result = await supabase.from('weekly_schedules').insert({ ...key, pickup_point_id: day.stop, ...morning, ...evening }).select(select).single();
    }
    if (result.error) return { ok: false, error: /closed/i.test(result.error.message) ? 'This day has closed for changes. Message the office if it’s urgent.' : bookingError(result.error) };
    const [row] = toRides([{ ...(result.data as object), week_start: key.week_start, day_of_week: key.day_of_week }]);
    onRides([...rides.filter((ride) => ride.date !== date), row].sort((a, b) => a.date.localeCompare(b.date)));
    return { ok: true };
  };

  /** The same weekday, from this date on. Returns how many days took the new times. */
  const saveFromNowOn = async (date: string, day: DayPlan): Promise<{ ok: true; days: number } | { ok: false; error: string }> => {
    if (demo) {
      const name = pickupPoints.find((point) => point.id === day.stop)?.name ?? '';
      const hit = (ride: BookedRide) => ride.date >= date && isoWeekday(ride.date) === isoWeekday(date) && (!ride.by_hand || ride.date === date);
      onRides(rides.map((ride) => (hit(ride) ? { ...ride, arrival_time: day.pickup, departure_time: day.dropoff, pickup_point_id: day.stop, pickup_points: { name }, morning_run_id: day.pickupRun || null, evening_run_id: day.returnRun || null } : ride)));
      return { ok: true, days: rides.filter(hit).length };
    }
    const { data, error } = await supabase.rpc('change_rides', { p_from: date, p_day: dayPayload(day) });
    if (error) return { ok: false, error: bookingError(error) };
    await reload();
    return { ok: true, days: Number((data as { days?: number } | null)?.days ?? 0) };
  };

  /** Stops booked rides from a date on: all of them, or one weekday. */
  const stopRides = async (from: string, weekday: number | null): Promise<{ ok: true; days: number } | { ok: false; error: string }> => {
    if (demo) {
      const gone = (ride: BookedRide) => ride.date >= from && (weekday === null || isoWeekday(ride.date) === weekday);
      onRides(rides.filter((ride) => !gone(ride)));
      return { ok: true, days: rides.filter(gone).length };
    }
    const { data, error } = await supabase.rpc('cancel_rides', { p_from: from, p_weekday: weekday });
    if (error) return { ok: false, error: bookingError(error) };
    await reload();
    return { ok: true, days: Number(data ?? 0) };
  };

  return { today, ready, last, semesterOn, termBreakOn, closedOn, reload, preview: (request: BookRequest) => ask(request, false), book: (request: BookRequest) => ask(request, true), saveDay, saveFromNowOn, stopRides };
}

export type Bookings = ReturnType<typeof useBookings>;
