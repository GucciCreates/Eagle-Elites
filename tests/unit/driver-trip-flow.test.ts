import { describe, expect, it } from 'vitest';
import {
  currentRider,
  firstName,
  legForTime,
  nextRider,
  parseIdList,
  remaining,
  shortTime,
  telHref,
  tripStage,
  type Rider,
} from '@/lib/driver/trip-flow';
import { nextMessage } from '@/lib/ops/trip-messages';

const riders: Rider[] = [
  { id: 'a', attendance: 'present' },
  { id: 'b', attendance: null },
  { id: 'c', attendance: 'absent' },
  { id: 'd', attendance: null },
];
const none = new Set<string>();

describe('driver trip flow', () => {
  it('morning: marked riders are done, the first unmarked is current', () => {
    expect(remaining('morning', riders, none).map((r) => r.id)).toEqual(['b', 'd']);
    expect(currentRider('morning', riders, none)?.id).toBe('b');
  });

  it('a rider chosen from the list becomes current while still waiting', () => {
    expect(currentRider('morning', riders, none, 'd')?.id).toBe('d');
    expect(currentRider('morning', riders, none, 'a')?.id).toBe('b');
  });

  it('next rider follows pickup order and wraps around', () => {
    expect(nextRider('morning', riders, none, 'b')?.id).toBe('d');
    expect(nextRider('morning', riders, none, 'd')?.id).toBe('b');
    expect(nextRider('morning', [{ id: 'z', attendance: null }], none, 'z')).toBeNull();
  });

  it('evening: absent riders skip the ride home, drop-offs are kept on the phone', () => {
    expect(remaining('evening', riders, none).map((r) => r.id)).toEqual(['a', 'b', 'd']);
    expect(remaining('evening', riders, new Set(['a', 'b'])).map((r) => r.id)).toEqual(['d']);
  });

  it('works out the stage', () => {
    const base = { leg: 'morning' as const, riders, dropped: none, started: false, finished: false };
    expect(tripStage({ ...base, riders: [] })).toBe('none');
    expect(tripStage(base)).toBe('start');
    expect(tripStage({ ...base, started: true })).toBe('run');
    expect(tripStage({ ...base, started: true, riders: riders.map((r) => ({ ...r, attendance: r.attendance ?? 'present' })) })).toBe('arrive');
    expect(tripStage({ ...base, started: true, finished: true })).toBe('done');
  });

  it('picks the leg from the time of day', () => {
    expect(legForTime('06:30')).toBe('morning');
    expect(legForTime('11:59')).toBe('morning');
    expect(legForTime('12:00')).toBe('evening');
  });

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

  it('reads stored id lists safely', () => {
    expect(parseIdList('["a","b",3]')).toEqual(['a', 'b']);
    expect(parseIdList('not json')).toEqual([]);
    expect(parseIdList(null)).toEqual([]);
  });

  it('"you are next" wording names the vehicle', () => {
    expect(nextMessage('morning', 'EE-12').message).toContain('Vehicle EE-12');
    expect(nextMessage('evening', null).title).toBe('Your stop is next');
  });
});
