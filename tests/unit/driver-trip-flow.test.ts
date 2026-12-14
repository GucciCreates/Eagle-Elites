import { describe, expect, it } from 'vitest';
import {
  activeShift, afterPlace, arrivedAt, boardedCount, campusShort, currentStep, dropLoop, endShift, firstName, headcount, isAbsent, isPresent, mapsHref, notReached, OTHER_STOP, presentCount, ridingCount, routeLine,
  saveRiders, shiftForNow, shiftsFromDailyList, shiftsFromRuns, shiftTitle, shortTime, skippedBetween, startsItself, stopProgress, telHref, tooEarly, vanHeld,
  type DailyRider, type DayTrip, type Shift, type ShiftRider,
} from '@/lib/driver/trip-flow';
import { hereMessage, nextMessage, startMessage } from '@/lib/ops/trip-messages';

const stop = (id: string, time: string | null) => ({ kind: 'stop' as const, time, pickup_point_id: id, route_id: null, name: id, latitude: null, longitude: null });
const campus = (id: string, time: string | null = null) => ({ kind: 'campus' as const, time, pickup_point_id: null, route_id: id, name: id, latitude: null, longitude: null });
const rider = (id: string, stopId: string, campusId: string, status: DayTrip['riders'][number]['status'] = 'booked', more: Partial<DayTrip['riders'][number]> = {}) => ({
  id, student_id: `s-${id}`, name: id, phone: null, route_id: campusId, pickup_point_id: stopId, stop_time: null, status, confirmed: false, walk_on: false, van_arrived_at: null, dropped_at: null, ...more,
});
const trip = (over: Partial<DayTrip>): DayTrip => ({
  id: 't1', name: 'Morning 2', leg: 'morning', starts_at: '09:30:00', started_at: '2026-12-14T04:25:00Z', finished_at: null, coaster_id: 'c', coaster_number: 'EE-12', seats: 28,
  stops: [stop('G-10', '09:30:00'), stop('F-10', '09:38:00'), stop('G-11', '09:46:00'), campus('NUST'), campus('FAST')],
  riders: [rider('a', 'G-10', 'NUST'), rider('b', 'G-10', 'FAST'), rider('c', 'F-10', 'NUST', 'skipped'), rider('d', 'G-11', 'FAST')],
  ...over,
});
const one = (over: Partial<DayTrip>, events: Parameters<typeof shiftsFromRuns>[1] = []) => shiftsFromRuns([trip(over)], events)[0];
const set = (shift: Shift, changes: Record<string, Partial<ShiftRider>>): Shift => ({ ...shift, riders: shift.riders.map((item) => ({ ...item, ...changes[item.id] })) });
const at = (shift: Shift, chosen?: string) => {
  const step = currentStep(shift, chosen);
  return 'place' in step ? `${step.phase}:${step.place.name}` : step.phase;
};

describe('a morning run', () => {
  const shift = one({});

  it('is ready at once, goes stop by stop past the empty one, then to each campus', () => {
    // Nothing has to be started first.
    expect(at(one({ started_at: null }))).toBe('stop:G-10');
    const first = afterPlace(shift, shift.places[0]);
    expect(at(first)).toBe('stop:G-11');
    const all = afterPlace(first, shift.places[2]);
    expect(currentStep(all)).toMatchObject({ phase: 'campus', place: { name: 'NUST' }, last: false });
    expect(currentStep(afterPlace(all, shift.places[3]))).toMatchObject({ phase: 'campus', place: { name: 'FAST' }, last: true });
    expect(at({ ...all, finishedAt: 'x' })).toBe('done');
    expect(skippedBetween(shift, shift.places[0], shift.places[2]).map((place) => place.name)).toEqual(['F-10']);
  });

  it('goes first where the driver tapped, never to an empty stop', () => {
    expect(at(shift, 'G-11')).toBe('stop:G-11');
    expect(at(shift, 'F-10')).toBe('stop:G-10');
  });

  it('counts everyone riding as present until the driver taps absent', () => {
    expect([ridingCount(shift), presentCount(shift), boardedCount(shift)]).toEqual([3, 3, 0]);
    const tapped = set(shift, { b: { absent: true } });
    expect([ridingCount(tapped), presentCount(tapped)]).toEqual([3, 2]);
    expect([isPresent(tapped.riders[1]), isAbsent(tapped.riders[1])]).toEqual([false, true]);
    // Skipped or cancelled: neither.
    expect([isPresent(shift.riders[2]), isAbsent(shift.riders[2])]).toEqual([false, false]);
    // A tap alone never moves the van on.
    expect(at(set(shift, { a: { absent: true }, b: { absent: true } }))).toBe('stop:G-10');
  });

  it('saves a stop: present unless tapped, as of when the van arrived', () => {
    const there = set(shift, { a: { arrivedAt: '2026-12-14T04:30:00Z' }, b: { arrivedAt: '2026-12-14T04:30:00Z', absent: true } });
    expect(arrivedAt(there, there.places[0])).toBe('2026-12-14T04:30:00Z');
    expect(saveRiders(there, [there.places[0]])).toEqual([
      { kind: 'status', riders: ['a'], status: 'boarded', boardedAt: '2026-12-14T04:30:00Z' },
      { kind: 'status', riders: ['b'], status: 'missed' },
    ]);
    // Riders already saved, and the ones who skipped, are left alone.
    expect(saveRiders(afterPlace(shift, shift.places[0]), shift.places.slice(0, 2))).toEqual([]);
  });

  it('ending saves everyone left and the campuses in between', () => {
    expect(endShift(set(shift, { d: { absent: true } }))).toEqual({
      saves: [{ kind: 'status', riders: ['a', 'b'], status: 'boarded' }, { kind: 'status', riders: ['d'], status: 'missed' }],
      campuses: ['NUST'],
    });
    expect(notReached(shift).map((place) => place.name)).toEqual(['G-11']);
    expect(notReached(afterPlace(shift, shift.places[0]))).toEqual([]);
  });

  it('leaves out a campus nobody is riding to, and finishes with nobody on board', () => {
    expect(currentStep(set(shift, { a: { status: 'missed' }, b: { status: 'boarded' }, d: { status: 'told' } }))).toMatchObject({ phase: 'campus', place: { name: 'FAST' }, last: true });
    expect(at(set(shift, { a: { status: 'missed' }, b: { status: 'missed' }, d: { status: 'told' } }))).toBe('finish');
  });

  it('numbers the stops along the route', () => {
    expect(headcount(shift, shift.places[1])).toBe(0);
    expect(stopProgress(shift, shift.places[2])).toEqual({ index: 3, total: 3 });
    expect(routeLine(shift)).toBe('G-10 → NUST & FAST');
    expect(shiftTitle(shift)).toBe('09:30 AM · NUST & FAST');
  });

  it('never loses a rider whose stop left the route', () => {
    const odd = one({ riders: [rider('a', 'I-8', 'NUST')] });
    expect(odd.places.map((place) => place.key)).toEqual(['G-10', 'F-10', 'G-11', OTHER_STOP, 'NUST', 'FAST']);
    expect(at(odd)).toBe('stop:Stop not set');
  });
});

describe('a return run', () => {
  const shift = one({
    leg: 'evening', starts_at: '15:30:00',
    stops: [campus('NUST', '15:30:00'), campus('FAST', '15:40:00'), stop('G-11', null), stop('F-10', null), stop('G-10', null)],
  });

  it('boards at each gate, then has nothing left to tap', () => {
    expect(currentStep(shift)).toMatchObject({ phase: 'gate', place: { name: 'NUST' }, last: false });
    const one = afterPlace(shift, shift.places[0]);
    expect(currentStep(one)).toMatchObject({ phase: 'gate', place: { name: 'FAST' }, last: true });
    expect(at(afterPlace(one, shift.places[1]))).toBe('road:FAST');
    expect(shiftTitle(shift)).toBe('03:30 PM · NUST & FAST Return');
  });

  it('lists the drop-offs of everyone on board, without the empty stops', () => {
    expect(dropLoop(shift).map((item) => [item.place.name, item.people])).toEqual([['G-11', 1], ['G-10', 2]]);
    expect(dropLoop(set(shift, { d: { absent: true } })).map((item) => item.place.name)).toEqual(['G-10']);
    expect(dropLoop(one({}))).toEqual([]);
  });

  it('ending saves both gates in one go', () => {
    expect(endShift(set(shift, { a: { absent: true } }))).toEqual({
      saves: [{ kind: 'status', riders: ['a'], status: 'missed' }, { kind: 'status', riders: ['b', 'd'], status: 'boarded' }],
      campuses: ['NUST', 'FAST'],
    });
  });

  it('reads the gates already left from the trip updates', () => {
    const events = [{ leg: 'evening' as const, kind: 'campus', created_at: 'x', trip_id: 't1', route_id: 'NUST' }, { leg: 'evening' as const, kind: 'campus', created_at: 'x', trip_id: 'other', route_id: 'FAST' }];
    expect(one({ leg: 'evening' }, events).passed).toEqual(['NUST']);
  });
});

describe('which shift', () => {
  const day = [one({ id: 'a', starts_at: '07:00:00', started_at: null }), one({ id: 'b', starts_at: '09:30:00', started_at: null }), one({ id: 'c', starts_at: '15:30:00', started_at: null })];
  it('opens on the running one, else the one closest to now', () => {
    expect(shiftForNow(day, '06:10')?.id).toBe('a');
    expect(shiftForNow(day, '09:50')?.id).toBe('b');
    expect(shiftForNow([{ ...day[0], finishedAt: 'x' }, { ...day[1], finishedAt: 'x' }, day[2]], '09:55')?.id).toBe('c');
    expect(shiftForNow([day[0], { ...day[1], startedAt: 'x' }, day[2]], '15:30')?.id).toBe('b');
    expect(shiftForNow(day.map((item) => ({ ...item, finishedAt: 'x' })), '20:00')?.id).toBe('c');
    expect(shiftForNow([], '09:00')).toBeNull();
  });

  it('asks before starting one that is hours away', () => {
    expect(tooEarly(day[2], '09:30')).toBe(true);
    expect(tooEarly(day[2], '14:40')).toBe(false);
    expect(tooEarly({ ...day[2], startedAt: 'x' }, '09:30')).toBe(false);
  });

  it('starts by itself only at driving speed, close to its time', () => {
    expect(startsItself(day[1], '09:15', 32)).toBe(true);
    expect(startsItself(day[1], '09:15', 4)).toBe(false);
    expect(startsItself(day[1], '09:15', null)).toBe(false);
    expect(startsItself(day[1], '08:30', 40)).toBe(false);
    expect(startsItself(day[1], '10:10', 40)).toBe(false);
    expect(startsItself({ ...day[1], startedAt: 'x' }, '09:15', 40)).toBe(false);
  });
});

describe('a day without runs', () => {
  const person = (id: string, stopName: string | null, more: Partial<DailyRider> = {}): DailyRider => ({ studentId: id, name: id, phone: null, stop: stopName, morningTime: '07:10:00', eveningTime: '16:30:00', confirmed: true, attendance: null, cancelled: false, arrivedAt: null, ...more });
  const van = { id: 'c', number: 'EE-12', seats: 26 };
  const list = [person('a', 'G-10', { attendance: 'present' }), person('b', 'G-11', { attendance: 'absent', morningTime: '07:20:00' }), person('c', 'G-11', { eveningTime: '14:30:00' }), person('d', 'G-10', { attendance: 'absent', cancelled: true })];

  it('becomes a morning and a return shift', () => {
    const [morning, evening] = shiftsFromDailyList(list, van, []);
    expect(morning.places.map((place) => [place.name, place.time])).toEqual([['G-10', '07:10:00'], ['G-11', '07:10:00'], ['Campus', null]]);
    expect(morning.riders.map((item) => item.status)).toEqual(['boarded', 'missed', 'booked', 'told']);
    expect(evening.places.map((place) => place.name)).toEqual(['Campus', 'G-11', 'G-10']);
    expect(evening.startsAt).toBe('14:30:00');
    // Missing the morning does not take anyone off the return; cancelling the day does.
    expect(Object.fromEntries(evening.riders.map((item) => [item.name, item.status]))).toEqual({ a: 'booked', b: 'booked', c: 'booked', d: 'told' });
    expect(shiftsFromDailyList([], van, [])).toEqual([]);
  });

  it('reads progress from the trip updates', () => {
    const [morning, evening] = shiftsFromDailyList(list, van, [
      { leg: 'morning', kind: 'on_the_way', created_at: '1' }, { leg: 'morning', kind: 'arrived', created_at: '2' }, { leg: 'evening', kind: 'on_the_way', created_at: '3' },
    ]);
    expect([morning.startedAt, morning.finishedAt]).toEqual(['1', '2']);
    expect(at(evening)).toBe('gate:Campus');
    expect(activeShift([morning, evening])?.id).toBe('day-evening');
    expect(endShift(evening).campuses).toEqual([]);
  });
});

describe('van check', () => {
  const ok = { fuel_ok: true, tyres_ok: true, lights_ok: true, brakes_ok: true, mirrors_horn_ok: true, cleared_at: null };
  it('is never required, but bad brakes or tyres hold the van until the office clears it', () => {
    expect(vanHeld(null)).toBe(false);
    expect(vanHeld(ok)).toBe(false);
    expect(vanHeld({ ...ok, lights_ok: false })).toBe(false);
    expect(vanHeld({ ...ok, brakes_ok: false })).toBe(true);
    expect(vanHeld({ ...ok, tyres_ok: false, cleared_at: '2026-12-14T02:00:00Z' })).toBe(false);
    // Before the database update the office can't clear a van, so it isn't held.
    expect(vanHeld({ ...ok, brakes_ok: false, cleared_at: undefined })).toBe(false);
  });
});

describe('links, names and messages', () => {
  it('formats names, times and phone links', () => {
    expect(firstName('Ayesha Khan')).toBe('Ayesha');
    expect(firstName(null)).toBe('Student');
    expect(shortTime('07:10:00')).toBe('7:10');
    expect(shortTime('16:30:00')).toBe('4:30');
    expect(shortTime(null)).toBeNull();
    expect(campusShort('NUST H-12')).toBe('NUST');
    expect(campusShort('FAST-NUCES')).toBe('FAST');
    expect(campusShort('G-11 Markaz → Air University (E-9 Campus)')).toBe('Air University');
    expect(telHref('0300 1234567')).toBe('tel:+923001234567');
    expect(telHref('923001234567')).toBe('tel:+923001234567');
    expect(telHref('123')).toBeNull();
  });

  it('opens the exact spot when the office set one', () => {
    expect(mapsHref({ name: 'G-11 Markaz', lat: 33.66, lng: 72.99 })).toContain('query=33.66%2C72.99');
    expect(mapsHref({ name: 'G-11 Markaz', lat: null, lng: null })).toContain('G-11%20Markaz%2C%20Islamabad');
    expect(mapsHref({ name: 'Wah Model Town', lat: null, lng: null })).toContain('Wah%20Model%20Town%2C%20Pakistan');
  });

  it('names the vehicle, and the gate on the way home', () => {
    expect(nextMessage('morning', 'EE-12').message).toContain('Vehicle EE-12');
    expect(nextMessage('evening', null).title).toBe('Your stop is next');
    expect(hereMessage('EE-12', 'evening').message).toContain('campus gate');
    expect(hereMessage('EE-12', 'morning').message).toContain('pickup point');
    expect(startMessage('evening', 'EE-12').message).toContain('gate');
  });
});
