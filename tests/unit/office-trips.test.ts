import { describe, expect, it } from 'vitest';
import { busyWith, groupsOf, gatesOf, genders, later, missedBy, movesTo, sharedVan, status, summaryText, tripOf, tripText, type OfficeDay, type Rider, type Van } from '@/lib/office/trips';
import { choiceOn, DEFAULT_RIDE_SETTINGS, draftFor, everyWeek, isValid, legState, openTimes, type RideData, type RideTime } from '@/lib/rides';

const DATE = '2026-12-23';
const at = (time: string, date = DATE) => ({ date, time });
const time = (id: string, clock: string, closes: string | null = null, kind: RideTime['kind'] = 'departure', stops: RideTime['stops'] = []): RideTime => ({ id, kind, time: clock, active: true, stops, closes });
const van = (id: string, seats: number): Van => ({ id, number: id.toUpperCase(), type: 'Van', seats, running: true, driver: 'Test Driver', phone: null });
const VANS = [van('v1', 2), van('v2', 14)];
const rider = (id: string, over: Partial<Rider> = {}): Rider => ({ id, name: id, phone: null, gender: null, university: 'NUST', area: 'Wah Cantt', stop: null, time: 'd1', van: null, sent: null, ...over });
const TIMES = [time('d1', '14:30', '11:00'), time('d2', '15:30'), time('d3', '17:30')];
const day = (riders: Rider[], over: Partial<OfficeDay> = {}): OfficeDay => ({ kind: 'departure', date: DATE, times: TIMES, riders, onRoad: [], cancelled: new Map(), ...over });
const say = (d: OfficeDay, now = at('12:00')) => status(d, tripOf(d, TIMES[0], VANS), DEFAULT_RIDE_SETTINGS, now)[1];

describe('what a trip needs next', () => {
  it('goes from open to sent', () => {
    expect(say(day([]))).toBe('Nobody yet');
    expect(say(day([rider('a')]), at('10:59'))).toBe('Still open');
    expect(say(day([rider('a')]), at('11:00'))).toBe('Choose vans');
    expect(say(day([rider('a'), rider('b', { van: 'v2' })]))).toBe('1 without a van');
    expect(say(day([rider('a', { van: 'v2' })]))).toBe('Ready to send');
    expect(say(day([rider('a', { van: 'v2', sent: 'v2' })]))).toBe('1 van');
    expect(say(day([rider('a', { van: 'v1', sent: 'v2' })]))).toBe('Send again');
    expect(say(day([rider('a', { van: 'v2', sent: 'v2' })]), at('14:30'))).toBe('Left');
  });
  it('someone who joins after sending still needs a van', () => {
    expect(say(day([rider('a', { van: 'v2', sent: 'v2' }), rider('b')]))).toBe('1 without a van');
  });
  it('counts who is over the seats, van by van', () => {
    const full = day(['a', 'b', 'c'].map((id) => rider(id, { van: 'v1' })));
    expect(tripOf(full, TIMES[0], VANS).extra).toBe(1);
    expect(say(full)).toBe('1 extra');
  });
  it('a van is out when another trip is within 110 minutes', () => {
    const d = day([rider('a', { van: 'v1' })]);
    expect(busyWith(d, 'v1', TIMES[1])?.id).toBe('d1');
    expect(busyWith(d, 'v1', TIMES[2])).toBeUndefined();
    expect(busyWith(d, 'v2', TIMES[1])).toBeUndefined();
    expect(busyWith({ ...d, cancelled: new Map([['d1', 'd2']]) }, 'v1', TIMES[1])).toBeUndefined();
  });
  it('a cancelled departure goes to the next one still running', () => {
    const next = (d: OfficeDay, from: RideTime) => movesTo(d, tripOf(d, from, VANS), at('12:00')).map((item) => item.id);
    expect(next(day([]), TIMES[0])).toEqual(['d2', 'd3']);
    expect(next(day([], { cancelled: new Map([['d2', 'd3']]) }), TIMES[0])).toEqual(['d3']);
    expect(next(day([]), TIMES[2])).toEqual([]);
    // One that calls at the students' university comes first, even when it is later.
    const only = { ...TIMES[1], gates: [{ university: 'NDU', time: '15:30' }] };
    const d = day([rider('a')], { times: [TIMES[0], only, TIMES[2]] });
    expect(next(d, TIMES[0])).toEqual(['d3', 'd2']);
    expect(missedBy(only, d.riders)).toEqual(['NUST']);
  });
});

describe('lists', () => {
  const stops = [{ id: 's1', name: 'First stop', area: null, time: '08:20' }, { id: 's2', name: 'Second stop', area: null, time: '08:40' }];
  const arrival = time('a1', '09:50', null, 'arrival', stops);
  const riders = [rider('Bilal', { time: 'a1', stop: 's2', van: 'v2' }), rider('Ayesha', { time: 'a1', stop: 's1', van: 'v2' }), rider('Hira', { time: 'a1', area: 'Taxila', stop: 's2' })];
  const d: OfficeDay = { kind: 'arrival', date: DATE, times: [arrival], riders, onRoad: [{ time: 'a1', van: 'v2', road: null, late: 25, note: 'Gate 2', sentNote: null }], cancelled: new Map() };
  const trip = tripOf(d, arrival, VANS);
  it('groups by area, then by stop in road order', () => {
    expect(groupsOf(d, trip).map((group) => [group.name, group.stops.map((stop) => stop.name)])).toEqual([['Wah Cantt', ['First stop', 'Second stop']], ['Taxila', ['Second stop']]]);
    expect(sharedVan(trip.riders)).toBeUndefined();
    expect(sharedVan(trip.left)).toBeNull();
  });
  it('writes the list with late times, and who has no van', () => {
    expect(tripText(d, trip, VANS)).toBe('9:50 AM arrival, Wednesday 23 December\n\nVan V2, Van, Test Driver (2: 0 male, 0 female, 2 not given)\n8:45 AM First stop: Ayesha\n9:05 AM Second stop: Bilal\nNote: Gate 2\n\nNo van yet (1: 0 male, 0 female, 1 not given)\n8:40 AM Second stop: Hira');
    expect(summaryText(d, VANS)).toBe('Wednesday 23 December\n\n9:50 AM arrival\nV2: 2 (NUST 2). 0 male, 0 female, 2 not given\nNo van yet: 1\n\nTotal: 3 (0 male, 0 female, 3 not given)');
    expect(later('23:50', 20)).toBe('00:10');
  });
});

describe('what the student may pick', () => {
  const data = (over: Partial<RideData> = {}): RideData => ({ settings: DEFAULT_RIDE_SETTINGS, times: TIMES, week: new Map([[3, { arrival: null, stop: null, departure: 'd1' }]]), days: new Map(), holidays: new Map(), ...over });
  it('each departure closes at its own time', () => {
    expect(openTimes(data(), 'departure', DATE, at('10:30')).map((item) => item.id)).toEqual(['d1']);
    expect(legState(data(), 'departure', DATE, at('10:30'))).toBe('open');
    expect(legState(data(), 'departure', DATE, at('11:00'))).toBe('closed');
  });
  it('a cancelled departure is not offered, and moves only that day', () => {
    const moved = data({ moved: new Map([[`${DATE}|d1`, 'd2']]) });
    expect(choiceOn(moved, DATE)?.departure).toBe('d2');
    expect(choiceOn(moved, '2026-12-30')?.departure).toBe('d1');
    expect(openTimes(moved, 'departure', DATE, at('08:00')).map((item) => item.id)).toEqual(['d2', 'd3']);
    expect(everyWeek(moved, DATE, { arrival: null, stop: null, departure: 'd2' }, at('08:00')).departure).toBe('d1');
    expect(everyWeek(moved, DATE, { arrival: null, stop: null, departure: 'd3' }, at('08:00')).departure).toBe('d3');
  });
});

describe('universities with their own times', () => {
  const gated: RideTime = { ...time('g1', '12:00', '10:00'), gates: [{ university: 'F8', time: '12:00' }, { university: 'NDU', time: '12:10' }] };
  const riders = [rider('Noor', { time: 'g1', university: 'NDU', gender: 'female', van: 'v2', sent: 'v2' }), rider('Omar', { time: 'g1', university: 'F8', gender: 'male', van: 'v2', sent: 'v2' })];
  const d = day(riders, { times: [gated] });
  it('gives each van its pickup order, and counts', () => {
    expect(gatesOf(gated, riders)).toEqual([{ name: 'F8', n: 1, time: '12:00' }, { name: 'NDU', n: 1, time: '12:10' }]);
    expect(genders(riders)).toBe('1 male, 1 female');
    expect(tripText(d, tripOf(d, gated, VANS), VANS)).toContain('(2: 1 male, 1 female)\n12:00 PM F8: Omar\n12:10 PM NDU: Noor');
  });
  it('has left once the last university is behind it', () => {
    const now = (clock: string) => status(d, tripOf(d, gated, VANS), DEFAULT_RIDE_SETTINGS, at(clock))[1];
    expect(now('12:05')).toBe('1 van');
    expect(now('12:10')).toBe('Left');
  });
  it('a new note has to be sent', () => {
    const noted = { ...d, onRoad: [{ time: 'g1', van: 'v2', road: null, late: 0, note: 'Gate 2', sentNote: null }] };
    expect(status(noted, tripOf(noted, gated, VANS), DEFAULT_RIDE_SETTINGS, at('11:00'))[1]).toBe('Send again');
  });
});

describe('a date with its own plan', () => {
  const exam: RideTime = { ...time('x1', '13:00'), plan: 'exam' };
  const week = new Map([[3, { arrival: null, stop: null, departure: 'd1' as string | null }]]);
  const data = (over: Partial<RideData> = {}): RideData => ({ settings: DEFAULT_RIDE_SETTINGS, times: [...TIMES, exam], week, days: new Map(), holidays: new Map(), plans: new Map([[DATE, { id: 'exam', name: 'Exam' }]]), ...over });
  const now = at('09:00');
  it('offers only its times, and asks again', () => {
    expect(openTimes(data(), 'departure', DATE, now).map((item) => item.id)).toEqual(['x1']);
    expect(openTimes(data(), 'departure', '2026-12-30', now).map((item) => item.id)).toEqual(['d1', 'd2', 'd3']);
    expect(draftFor(data(), DATE, now).departure).toBeUndefined();
    expect(isValid(data(), week.get(3)!, DATE)).toBe(false);
    expect(isValid(data(), week.get(3)!)).toBe(true);
  });
  it('the old time’s deadline doesn’t count', () => {
    const late = data({ times: [{ ...TIMES[0], closes: '08:00' }, exam] });
    expect(legState(late, 'departure', DATE, now)).toBe('open');
  });
  it('back to Regular, the usual time counts again', () => {
    const back = data({ plans: new Map(), days: new Map([[DATE, { arrival: null, stop: null, departure: 'x1' }]]) });
    expect(choiceOn(back, DATE)?.departure).toBe('d1');
    expect(choiceOn({ ...back, days: new Map([[DATE, { arrival: null, stop: null, departure: null }]]) }, DATE)?.departure).toBeNull();
  });
  it('a departure for other universities is not offered', () => {
    const other = data({ plans: new Map(), times: [{ ...TIMES[0], mine: false }, TIMES[1]] });
    expect(openTimes(other, 'departure', DATE, now).map((item) => item.id)).toEqual(['d2']);
    expect(draftFor(other, DATE, now).departure).toBeUndefined();
  });
});
