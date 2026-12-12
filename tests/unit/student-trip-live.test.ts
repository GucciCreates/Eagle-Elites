import { describe, expect, it } from 'vitest';
import { activeLeg, daysBetween, initials, isVanMoving, liveTrip, monthLabel, monthStart, rateableLeg, type LiveEvent } from '@/lib/student/trip-live';
import { clockMinutes, clockText, pickupCountdown, stopWait } from '@/lib/student/trip-live';

const ev = (leg: LiveEvent['leg'], kind: LiveEvent['kind'], at: string, extra: Partial<LiveEvent> = {}): LiveEvent => ({
  leg,
  kind,
  problem_type: null,
  created_at: `2026-12-02T${at}:00Z`,
  resolved_at: null,
  ...extra,
});

describe('student live trip', () => {
  it('waits until the driver starts', () => {
    expect(liveTrip({ events: [], leg: 'morning', attendance: null })).toMatchObject({ stage: 'waiting', progress: 4, problem: null });
  });

  it('moves along the track with driver updates', () => {
    const events = [ev('morning', 'on_the_way', '01:30')];
    expect(liveTrip({ events, leg: 'morning', attendance: null }).stage).toBe('left');
    events.push(ev('morning', 'arriving', '01:50'));
    expect(liveTrip({ events, leg: 'morning', attendance: null })).toMatchObject({ stage: 'near', progress: 72 });
    expect(liveTrip({ events, leg: 'morning', attendance: 'present' }).stage).toBe('onboard');
    events.push(ev('morning', 'arrived', '02:40'));
    expect(liveTrip({ events, leg: 'morning', attendance: 'present' }).stage).toBe('done');
  });

  it('shows an open problem until it is resolved or the trip is done', () => {
    const events = [ev('morning', 'on_the_way', '01:30'), ev('morning', 'problem', '01:40', { problem_type: 'traffic' })];
    expect(liveTrip({ events, leg: 'morning', attendance: null }).problem).toBe('traffic');
    events[1].resolved_at = '2026-12-02T01:55:00Z';
    expect(liveTrip({ events, leg: 'morning', attendance: null }).problem).toBeNull();
  });

  it('ignores the other leg', () => {
    expect(liveTrip({ events: [ev('morning', 'arrived', '02:40')], leg: 'evening', attendance: 'present' }).stage).toBe('waiting');
  });

  it('switches to the return trip after the morning is done or at noon', () => {
    expect(activeLeg([], '07:00', true)).toBe('morning');
    expect(activeLeg([ev('morning', 'arrived', '02:40')], '08:00', true)).toBe('evening');
    expect(activeLeg([], '12:30', true)).toBe('evening');
    expect(activeLeg([], '12:30', false)).toBe('morning');
  });

  it('knows when a van is on the road', () => {
    const started = ev('morning', 'on_the_way', '02:00');
    const arrived = ev('morning', 'arrived', '03:00');
    expect(isVanMoving([])).toBe(false);
    expect(isVanMoving([started])).toBe(true);
    expect(isVanMoving([started, arrived])).toBe(false);
    expect(isVanMoving([started, arrived, ev('evening', 'on_the_way', '11:00')])).toBe(true);
  });

  it('keeps a morning van on screen past noon while it is still on the road', () => {
    const started = [ev('morning', 'on_the_way', '06:30')]; // 11:30 in Pakistan
    const at = (time: string) => Date.parse(`2026-12-02T${time}:00Z`);
    expect(activeLeg(started, '12:15', true, at('07:15'))).toBe('morning');
    expect(activeLeg([...started, ev('morning', 'arrived', '07:20')], '12:21', true, at('07:21'))).toBe('evening');
    // The driver forgot to tap "We arrived": the return trip shows after three hours.
    expect(activeLeg(started, '14:45', true, at('09:45'))).toBe('evening');
  });

  it('offers a rating once a leg is finished and not yet rated', () => {
    expect(rateableLeg({ events: [], now: '08:00', attendance: null, rated: [] })).toBeNull();
    expect(rateableLeg({ events: [ev('morning', 'arrived', '02:40')], now: '08:00', attendance: 'present', rated: [] })).toBe('morning');
    expect(rateableLeg({ events: [], now: '13:00', attendance: 'present', rated: [] })).toBe('morning');
    expect(rateableLeg({ events: [], now: '13:00', attendance: 'present', rated: ['morning'] })).toBeNull();
    // Picked up after noon with the van still on the road: nothing to rate yet.
    expect(rateableLeg({ events: [ev('morning', 'on_the_way', '07:30')], now: '13:00', attendance: 'present', rated: [], nowMs: Date.parse('2026-12-02T08:00:00Z') })).toBeNull();
    expect(rateableLeg({ events: [ev('evening', 'arrived', '12:00')], now: '17:30', attendance: 'present', rated: ['morning'] })).toBe('evening');
    expect(rateableLeg({ events: [ev('morning', 'arrived', '02:40')], now: '13:00', attendance: 'absent', rated: [] })).toBeNull();
  });

  it('formats months, ranges and initials', () => {
    expect(monthStart('2026-12-14')).toBe('2026-12-01');
    expect(monthLabel('2026-12-01')).toBe('December 2026');
    expect(daysBetween('2026-12-20', '2026-12-31')).toBe(12);
    expect(initials('Ayesha Khan')).toBe('AK');
    expect(initials('Bilal')).toBe('B');
    expect(initials('')).toBe('S');
  });
});

describe('pickupCountdown', () => {
  const base = { leg: 'morning' as const, stage: 'waiting' as const, pickupMinutes: 7 * 60 + 15, arrivedAt: null, nowMs: 0, waitMinutes: 3 };

  it('counts down to pickup and says when to leave', () => {
    expect(pickupCountdown({ ...base, nowMinutes: 6 * 60 + 50 })).toEqual({ tone: 'muted', text: 'Pickup in 25 min', urgent: false });
    expect(pickupCountdown({ ...base, nowMinutes: 5 * 60 + 15 })?.text).toBe('Pickup in 2 h');
    expect(pickupCountdown({ ...base, nowMinutes: 7 * 60 + 5 })?.text).toBe('Leave now · pickup in 10 min');
    expect(pickupCountdown({ ...base, nowMinutes: 7 * 60 + 16 })?.text).toBe('Pickup time. Be at your stop');
    expect(pickupCountdown({ ...base, nowMinutes: 2 * 60 })).toBeNull();
  });

  it('matches the driver wait timer once the van is at the stop', () => {
    const arrivedAt = '2026-12-03T02:15:00.000Z';
    const at = Date.parse(arrivedAt);
    expect(pickupCountdown({ ...base, nowMinutes: 0, arrivedAt, nowMs: at + 30_000 })?.text).toBe('Van is at your stop · 2:30 left');
    expect(pickupCountdown({ ...base, nowMinutes: 0, arrivedAt, nowMs: at + 200_000 })?.text).toBe('Van is at your stop. Go now');
  });

  it('shows nothing once on board, on the return leg, and says when the van is near', () => {
    expect(pickupCountdown({ ...base, stage: 'onboard', nowMinutes: 7 * 60 })).toBeNull();
    expect(pickupCountdown({ ...base, leg: 'evening', nowMinutes: 7 * 60 })).toBeNull();
    expect(pickupCountdown({ ...base, stage: 'near', nowMinutes: 7 * 60 })?.text).toBe('Van arriving · about 10 min');
  });

  it('reads database clock times', () => {
    expect(clockMinutes('07:15:00')).toBe(435);
    expect(clockMinutes(null)).toBeNull();
  });
});

describe('stopWait', () => {
  const at = '2026-12-09T02:00:00.000Z';
  const t = (seconds: number) => Date.parse(at) + seconds * 1000;
  it('is null before "I\'m here" or for a bad time', () => {
    expect(stopWait(null, t(0), 3)).toBeNull();
    expect(stopWait('not a time', t(0), 3)).toBeNull();
  });
  it('counts down the wait and how much is used', () => {
    expect(stopWait(at, t(0), 3)).toEqual({ left: 180, used: 0 });
    expect(stopWait(at, t(90), 3)).toEqual({ left: 90, used: 0.5 });
    expect(stopWait(at, t(400), 3)).toEqual({ left: 0, used: 1 });
  });
  it('treats a phone clock behind the server as a fresh wait', () => {
    expect(stopWait(at, t(-30), 3)).toEqual({ left: 180, used: 0 });
  });
  it('formats seconds as m:ss', () => {
    expect(clockText(185)).toBe('3:05');
    expect(clockText(0)).toBe('0:00');
  });
});
