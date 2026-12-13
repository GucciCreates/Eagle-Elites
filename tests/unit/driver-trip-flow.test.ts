import { describe, expect, it } from 'vitest';
import {
  activeShift, boardedCount, currentStep, DAY_CAMPUS, firstName, getOffAt, headcount, mapsHref, nextShift, OTHER_STOP, ridingCount, routeLine,
  shiftsFromDailyList, shiftsFromRuns, shortTime, startBlock, stopProgress, telHref, waitEnds,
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

  it('goes stop by stop, skips the empty one, then each campus', () => {
    expect(at(one({ started_at: null }))).toBe('ready');
    expect(at(shift)).toBe('stop:G-10');
    const first = set(shift, { a: { status: 'boarded' }, b: { status: 'boarded' } });
    expect(at(first)).toBe('stop:G-11');
    const all = set(first, { d: { status: 'missed' } });
    expect(currentStep(all)).toMatchObject({ phase: 'campus', place: { name: 'NUST' }, last: false });
    expect(currentStep({ ...all, passed: ['NUST'] })).toMatchObject({ phase: 'campus', place: { name: 'FAST' }, last: true });
    expect(at({ ...all, finishedAt: 'x' })).toBe('done');
  });

  it('brings a stop back after an undo, and goes first where the driver tapped', () => {
    expect(at(shift, 'G-11')).toBe('stop:G-11');
    expect(at(shift, 'F-10')).toBe('stop:G-10');
  });

  it('leaves out a campus nobody is riding to, and finishes with nobody on board', () => {
    expect(currentStep(set(shift, { a: { status: 'missed' }, b: { status: 'boarded' }, d: { status: 'told' } }))).toMatchObject({ phase: 'campus', place: { name: 'FAST' }, last: true });
    expect(at(set(shift, { a: { status: 'missed' }, b: { status: 'missed' }, d: { status: 'told' } }))).toBe('finish');
  });

  it('counts riders, and numbers the stops along the route', () => {
    expect([ridingCount(shift), boardedCount(shift)]).toEqual([3, 0]);
    expect(headcount(shift, shift.places[1])).toBe(0);
    expect(stopProgress(shift, shift.places[2])).toEqual({ index: 3, total: 3 });
    expect(routeLine(shift)).toBe('G-10 → NUST & FAST');
  });

  it('never loses a rider whose stop left the route', () => {
    const odd = one({ riders: [rider('a', 'I-8', 'NUST')] });
    expect(odd.places.map((place) => place.key)).toEqual(['G-10', 'F-10', 'G-11', OTHER_STOP, 'NUST', 'FAST']);
    expect(at(odd)).toBe('stop:Stop not set');
  });
});

describe('a return run', () => {
  const shift = one({
    leg: 'evening',
    stops: [campus('NUST', '15:30:00'), campus('FAST', '15:40:00'), stop('G-11', null), stop('F-10', null), stop('G-10', null)],
  });

  it('boards at each gate, then drops off in order, driving past empty stops', () => {
    expect(currentStep(shift)).toMatchObject({ phase: 'gate', place: { name: 'NUST' }, last: false });
    // Ticking everyone does not leave the gate: the driver does.
    const boarded = set(shift, { a: { status: 'boarded' }, b: { status: 'boarded' }, d: { status: 'boarded' } });
    expect(at(boarded)).toBe('gate:NUST');
    expect(currentStep({ ...boarded, passed: ['NUST'] })).toMatchObject({ phase: 'gate', place: { name: 'FAST' }, last: true });
    const left = { ...boarded, passed: ['NUST', 'FAST'] };
    expect(at(left)).toBe('drop:G-11');
    expect(at(set(left, { d: { droppedAt: 'x' } }))).toBe('drop:G-10');
    expect(at(set(left, { a: { droppedAt: 'x' }, b: { droppedAt: 'x' }, d: { droppedAt: 'x' } }))).toBe('finish');
    expect(getOffAt(left, left.places[4]).map((item) => item.name)).toEqual(['a', 'b']);
  });

  it('someone who missed the gate has no drop-off', () => {
    const left = { ...set(shift, { a: { status: 'boarded' }, b: { status: 'boarded' }, d: { status: 'missed' } }), passed: ['NUST', 'FAST'] };
    expect(at(left)).toBe('drop:G-10');
  });

  it('reads the gates already left from the trip updates', () => {
    const events = [{ leg: 'evening' as const, kind: 'campus', created_at: 'x', trip_id: 't1', route_id: 'NUST' }, { leg: 'evening' as const, kind: 'campus', created_at: 'x', trip_id: 'other', route_id: 'FAST' }];
    expect(one({ leg: 'evening' }, events).passed).toEqual(['NUST']);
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
    expect(evening.passed).toEqual([DAY_CAMPUS]);
    expect(activeShift([morning, evening])?.id).toBe('day-evening');
    expect(nextShift(shiftsFromDailyList(list, van, []))?.id).toBe('day-morning');
  });
});

describe('waiting', () => {
  const day = '2026-12-14';
  it('starts when the van arrives, but never before the riders’ own time', () => {
    expect(waitEnds(null, '07:10:00', day, 3)).toBeNull();
    expect(waitEnds('2026-12-14T02:12:00Z', '07:10:00', day, 3)).toBe(Date.parse('2026-12-14T02:15:00Z'));
    expect(waitEnds('2026-12-14T02:00:00Z', '07:10:00', day, 3)).toBe(Date.parse('2026-12-14T02:13:00Z'));
    expect(waitEnds('2026-12-14T02:00:00Z', null, day, 3)).toBe(Date.parse('2026-12-14T02:03:00Z'));
  });
});

describe('van check', () => {
  const ok = { fuel_ok: true, tyres_ok: true, lights_ok: true, brakes_ok: true, mirrors_horn_ok: true, cleared_at: null };
  it('needs one check, and holds the van for brakes or tyres until the office clears it', () => {
    expect(startBlock(null)).toBe('no_check');
    expect(startBlock(ok)).toBeNull();
    expect(startBlock({ ...ok, lights_ok: false })).toBeNull();
    expect(startBlock({ ...ok, brakes_ok: false })).toBe('held');
    expect(startBlock({ ...ok, tyres_ok: false, cleared_at: '2026-12-14T02:00:00Z' })).toBeNull();
    // Before the database update the office can't clear a van, so it isn't held.
    expect(startBlock({ ...ok, brakes_ok: false, cleared_at: undefined })).toBeNull();
  });
});

describe('links, names and messages', () => {
  it('formats names, times and phone links', () => {
    expect(firstName('Ayesha Khan')).toBe('Ayesha');
    expect(firstName(null)).toBe('Student');
    expect(shortTime('07:10:00')).toBe('7:10');
    expect(shortTime('16:30:00')).toBe('4:30');
    expect(shortTime(null)).toBeNull();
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
