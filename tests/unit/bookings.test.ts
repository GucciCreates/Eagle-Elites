import { describe, expect, it } from 'vitest';
import type { Run } from '@/lib/runs/plan';
import {
  bookingRange,
  bookLocally,
  breakOn,
  daysText,
  firstOpenDay,
  fitPlan,
  monthEnd,
  monthGrid,
  nextWeekText,
  offGroups,
  semesterFor,
  usualWeek,
  weekLine,
  weekPayload,
  type BookedRide,
  type DayPlan,
  type Term,
} from '@/lib/student/bookings';
import { addDays, weekdayOf, weekStartOf } from '@/lib/date/pakistan';
import { DEFAULT_OPERATIONS_SETTINGS } from '@/lib/settings/operations';

const day = (pickup = '07:10', dropoff = '15:30'): DayPlan => ({ stop: 'g11', pickup, dropoff, pickupRun: '', returnRun: '' });
const ride = (date: string, pickup = '07:10', by_hand = false): BookedRide => ({
  id: date, week_start: weekStartOf(date), date, day_of_week: weekdayOf(date), arrival_time: pickup, departure_time: '15:30',
  change_count: 0, last_changed_at: null, pickup_point_id: 'g11', pickup_points: { name: 'G-11' }, morning_run_id: null, evening_run_id: null, by_hand,
}) as unknown as BookedRide;
const term = (university: string, starts_on: string, ends_on: string): Term => ({ id: `${university}${starts_on}`, university, starts_on, ends_on });

describe('how long a booking runs', () => {
  it('covers a day, the rest of a week, a month or the semester', () => {
    const semester = term('NUST', '2026-12-07', '2027-01-22');
    expect(bookingRange('day', '2026-12-16', null)).toEqual({ from: '2026-12-16', to: '2026-12-16' });
    expect(bookingRange('week', '2026-12-16', null)).toEqual({ from: '2026-12-16', to: '2026-12-20' });
    expect(bookingRange('month', '2026-12-16', null)).toEqual({ from: '2026-12-16', to: '2027-01-15' });
    expect(bookingRange('semester', '2026-12-16', semester)).toEqual({ from: '2026-12-16', to: '2027-01-22' });
    // Booked before it starts: from its first day.
    expect(bookingRange('semester', '2026-12-01', semester)).toEqual({ from: '2026-12-07', to: '2027-01-22' });
    expect(bookingRange('semester', '2026-12-16', null)).toBeNull();
  });

  it('ends a month sensibly in short months', () => {
    expect(monthEnd('2026-12-15')).toBe('2027-01-14');
    expect(monthEnd('2027-01-31')).toBe('2027-02-27');
    expect(monthEnd('2027-02-01')).toBe('2027-02-28');
  });

  it('finds the university’s own semester and breaks, however it is spelled', () => {
    const terms = [term('Air University', '2027-02-01', '2027-06-01'), term(' air  university ', '2026-09-01', '2027-01-15'), term('NUST', '2026-09-01', '2027-01-01')];
    expect(semesterFor(terms, 'Air University', '2026-12-10')?.ends_on).toBe('2027-01-15');
    expect(semesterFor(terms, 'Air University', '2027-01-20')?.ends_on).toBe('2027-06-01');
    expect(semesterFor(terms, 'FAST', '2026-12-10')).toBeNull();
    expect(semesterFor(terms, null, '2026-12-10')).toBeNull();
    const breaks = [{ ...term('NUST', '2026-12-24', '2026-12-31'), reason: 'Winter break' }];
    expect(breakOn(breaks, 'nust', '2026-12-31')?.reason).toBe('Winter break');
    expect(breakOn(breaks, 'nust', '2027-01-01')).toBeNull();
    expect(breakOn(breaks, 'FAST', '2026-12-31')).toBeNull();
  });

  it('starts tomorrow, the day after once pickups have closed, and never before the first riding day', () => {
    expect(firstOpenDay('2026-12-14', '20:59', DEFAULT_OPERATIONS_SETTINGS)).toBe('2026-12-15');
    expect(firstOpenDay('2026-12-14', '21:00', DEFAULT_OPERATIONS_SETTINGS)).toBe('2026-12-16');
    expect(firstOpenDay('2026-12-14', '12:00', DEFAULT_OPERATIONS_SETTINGS, '2026-12-20')).toBe('2026-12-20');
    expect(firstOpenDay('2026-12-14', '12:00', DEFAULT_OPERATIONS_SETTINGS, '2026-12-01')).toBe('2026-12-15');
    // On Saturday before cutoff, skip Sunday (non-riding day) and open on Monday.
    expect(firstOpenDay('2026-12-19', '12:00', DEFAULT_OPERATIONS_SETTINGS)).toBe('2026-12-21');
    expect(firstOpenDay('2026-12-19', '21:00', DEFAULT_OPERATIONS_SETTINGS)).toBe('2026-12-21');
  });

  it('lays a month out Monday first', () => {
    const grid = monthGrid('2026-12-01');
    expect(grid[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(grid.flat().filter(Boolean)).toHaveLength(31);
  });
});

describe('the times a booking starts from', () => {
  it('takes what is booked ahead, and a day changed by hand only when nothing else is booked', () => {
    const plan = usualWeek([ride('2026-12-14', '09:00', true), ride('2026-12-21'), ride('2026-12-22', '08:40', true)], null, '2026-12-14', 'g11');
    expect(plan[1]?.pickup).toBe('07:10');
    expect(plan[2]?.pickup).toBe('08:40');
  });

  it('falls back to the last booking, then to the last week ridden', () => {
    const booking = { kind: 'week' as const, starts_on: '2026-12-07', ends_on: '2026-12-13', created_at: '', days: { 3: { pickup_point_id: 'f10', morning_run_id: 'm1', evening_run_id: null, morning: '07:20:00', evening: '15:30:00' } } };
    expect(usualWeek([ride('2026-12-07')], booking, '2026-12-14', 'g11')).toEqual({ 3: { stop: 'f10', pickup: '07:20', dropoff: '15:30', pickupRun: 'm1', returnRun: '' } });
    expect(Object.keys(usualWeek([ride('2026-12-01'), ride('2026-12-07'), ride('2026-12-08')], null, '2026-12-14', 'g11'))).toEqual(['1', '2']);
    expect(usualWeek([], null, '2026-12-14', 'g11')).toEqual({});
  });

  it('sends a run without a time, and a plain time without a run', () => {
    expect(weekPayload({ 1: { ...day(), pickupRun: 'm1' }, 2: undefined })).toEqual({ 1: { pickup_point_id: 'g11', morning_run_id: 'm1', evening_run_id: null, morning: null, evening: '15:30' } });
  });

  it('leaves out a run that doesn’t go on that day', () => {
    const run = { id: 'm1', name: 'Morning 1', leg: 'morning', weekdays: [1, 2], active: true, stops: [{ kind: 'stop', placeId: 'g11', name: 'G-11', position: 1, time: '07:10' }, { kind: 'campus', placeId: 'air', name: 'Air', position: 2, time: null }] } as unknown as Run;
    const lists = { runs: [run], campusId: 'air', times: { arrival: [], departure: [] } };
    expect(fitPlan({ ...day(), pickupRun: 'm1' }, '2026-12-14', lists)).toMatchObject({ pickupRun: 'm1', pickup: '07:10', dropoff: '15:30' });
    expect(fitPlan({ ...day(), pickupRun: 'm1' }, '2026-12-18', lists)).toMatchObject({ pickupRun: '', pickup: '' });
  });
});

describe('words for a week', () => {
  it('joins days in a row and days with the same time', () => {
    expect(daysText([1, 2, 3, 4])).toBe('Mon to Thu');
    expect(daysText([5, 1, 3, 4])).toBe('Mon, Wed to Fri');
    expect(daysText([1, 2])).toBe('Mon, Tue');
    expect(weekLine([1, 2, 4, 5].map((weekday) => ({ weekday, time: '07:15' })).concat({ weekday: 3, time: '09:20:00' }))).toBe('Mon, Tue, Thu, Fri 7:15 AM, Wed 9:20 AM');
  });

  it('writes Saturday’s message, with free weekdays and a booking that ends', () => {
    const rides = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].map((date) => ({ date, morning: '07:10:00' }));
    expect(nextWeekText(rides, '2027-01-20', '2026-12-14')).toBe('Mon to Thu 7:10 AM, Fri off.');
    expect(nextWeekText(rides, '2026-12-17', '2026-12-14')).toBe('Mon to Thu 7:10 AM, Fri off. Your booking ends on Thu 17 Dec.');
  });

  it('shows a break once, and single holidays on their own', () => {
    expect(offGroups([{ date: '2026-12-24', reason: 'Winter break' }, { date: '2026-12-28', reason: 'Winter break' }, { date: '2026-12-25', reason: 'Quaid-e-Azam Day' }])).toEqual([
      { reason: 'Winter break', text: '24 Dec to 28 Dec', days: 2 },
      { reason: 'Quaid-e-Azam Day', text: 'Fri 25 Dec', days: 1 },
    ]);
  });
});

describe('booking in the demo follows the database', () => {
  const book = (input: Partial<Parameters<typeof bookLocally>[0]>) =>
    bookLocally({ kind: 'week', from: '2026-12-15', plan: { 2: day(), 3: day(), 4: day() }, rides: [], semester: null, replaceChanged: false, isOpen: () => true, offReason: () => null, stopName: () => 'G-11', ...input });

  it('keeps days changed by hand unless asked, and says what changes', () => {
    const rides = [ride('2026-12-15', '09:00', true), ride('2026-12-16', '09:00'), ride('2026-12-18')];
    const kept = book({ rides });
    if ('error' in kept) throw new Error(kept.error);
    expect(kept.result).toMatchObject({ days: 3, kept: ['2026-12-15'], changed: ['2026-12-16'], removed: ['2026-12-18'] });
    expect(kept.rides.map((item) => [item.date, item.arrival_time])).toEqual([['2026-12-15', '09:00'], ['2026-12-16', '07:10'], ['2026-12-17', '07:10']]);
    const all = book({ rides, replaceChanged: true });
    if ('error' in all) throw new Error(all.error);
    expect(all.result).toMatchObject({ kept: [], changed: ['2026-12-15', '2026-12-16'] });
  });

  it('leaves out days without service, and days that have closed', () => {
    const answer = book({ isOpen: (date) => date > '2026-12-15', offReason: (date) => (date === '2026-12-16' ? 'Holiday' : null) });
    if ('error' in answer) throw new Error(answer.error);
    expect(answer.result).toMatchObject({ days: 1, first: '2026-12-17', last: '2026-12-17', closed: ['2026-12-15'], off: [{ date: '2026-12-16', reason: 'Holiday' }] });
  });

  it('explains why nothing can be booked', () => {
    expect(book({ kind: 'semester' })).toEqual({ error: 'The office has not set your semester dates yet. Book a month for now.' });
    expect(book({ kind: 'day', from: addDays('2026-12-14', 1), isOpen: () => false })).toEqual({ error: 'Pickup for this day has closed.' });
    expect(book({ plan: {} })).toEqual({ error: 'There are no days left to book in that time.' });
  });
});
