import { describe, expect, it } from 'vitest';
import { canUndo, choiceOn, closesAt, dayWord, draftFor, everyWeek, isValid, legState, longDate, missingFrom, nextDepartureDay, nextRideDay, nth, parseRideSettings, rideWeek, stopFor, toChoice, withoutRides, type Choice, type RideData } from '../../lib/rides';

const stop = (id: string, time: string) => ({ id, name: id, area: null, time });
const data = (change: Partial<RideData> = {}): RideData => ({
  settings: parseRideSettings(null),
  times: [
    { id: 'a1', kind: 'arrival', time: '08:30', active: true, stops: [stop('home', '06:40'), stop('lala', '06:50')] },
    { id: 'a2', kind: 'arrival', time: '10:30', active: true, stops: [stop('lala', '08:50')] },
    { id: 'd1', kind: 'departure', time: '14:30', active: true, stops: [] },
    { id: 'd2', kind: 'departure', time: '17:30', active: false, stops: [] },
  ],
  week: new Map([1, 2, 3, 4, 5].map((day) => [day, usual])),
  days: new Map(),
  holidays: new Map(),
  ...change,
});
const usual: Choice = { arrival: 'a1', stop: 'home', departure: 'd1' };
const away: Choice = { arrival: null, stop: null, departure: null };
// Tuesday 22 December 2026.
const at = (time: string, date = '2026-12-22') => ({ date, time });

describe('ride settings', () => {
  it('falls back to 5 PM, 10 AM and Monday to Friday', () => {
    expect(parseRideSettings({ arrival_cutoff: '5pm', days: 'all' })).toEqual({ arrival_cutoff: '17:00', departure_cutoff: '10:00', days: [1, 2, 3, 4, 5] });
    expect(parseRideSettings({ departure_cutoff: '11:30', days: [6, 1, 1, 9] })).toEqual({ arrival_cutoff: '17:00', departure_cutoff: '11:30', days: [1, 6] });
  });
});

describe('what a student does on a day', () => {
  it('uses the day’s own change before the usual week', () => {
    const changed = data({ days: new Map([['2026-12-23', away]]) });
    expect(choiceOn(changed, '2026-12-23')).toEqual(away);
    expect(choiceOn(changed, '2026-12-30')).toEqual(usual);
    expect(choiceOn(changed, '2026-12-26')).toBeNull();
  });
  it('keeps their own stop where the arrival has it, and asks where it doesn’t', () => {
    expect(stopFor(data(), 'a1', 'home', 'lala')).toBe('home');
    expect(stopFor(data(), 'a2', 'home')).toBeNull();
    expect(stopFor(data(), 'a2', 'home', 'lala')).toBe('lala');
    expect(stopFor(data(), null, 'home')).toBeNull();
  });
  it('only accepts times the office still offers, with a stop', () => {
    expect(isValid(data(), usual)).toBe(true);
    expect(isValid(data(), away)).toBe(true);
    expect(isValid(data(), { ...usual, stop: null })).toBe(false);
    expect(isValid(data(), { ...usual, arrival: 'a2' })).toBe(false);
    expect(isValid(data(), { ...usual, departure: 'd2' })).toBe(false);
  });
});

describe('deadlines', () => {
  it('closes arrivals the day before and departures on the day', () => {
    expect(closesAt(data().settings, 'arrival', '2026-12-23')).toEqual({ date: '2026-12-22', time: '17:00' });
    expect(closesAt(data().settings, 'departure', '2026-12-23')).toEqual({ date: '2026-12-23', time: '10:00' });
    expect(legState(data(), 'arrival', '2026-12-23', at('16:59'))).toBe('open');
    expect(legState(data(), 'arrival', '2026-12-23', at('17:00'))).toBe('closed');
    expect(legState(data(), 'departure', '2026-12-23', at('17:00'))).toBe('open');
  });
  it('leaves only “not coming” until the ride goes', () => {
    expect(legState(data(), 'arrival', '2026-12-22', at('08:29'))).toBe('closed');
    expect(legState(data(), 'arrival', '2026-12-22', at('08:30'))).toBe('gone');
    expect(legState(data(), 'departure', '2026-12-22', at('14:29'))).toBe('closed');
    expect(legState(data({ days: new Map([['2026-12-22', away]]) }), 'departure', '2026-12-22', at('12:00'))).toBe('gone');
  });
});

describe('the next ride', () => {
  it('is today until the last ride has gone', () => {
    expect(nextRideDay(data(), at('07:00'), null)).toBe('2026-12-22');
    expect(nextRideDay(data(), at('14:29'), null)).toBe('2026-12-22');
    expect(nextRideDay(data(), at('14:30'), null)).toBe('2026-12-23');
  });
  it('passes weekends, holidays, a day off today and days before the first ride', () => {
    expect(nextRideDay(data({ holidays: new Map([['2026-12-25', 'Quaid-e-Azam Day']]) }), at('18:00', '2026-12-24'), null)).toBe('2026-12-28');
    expect(nextRideDay(data({ days: new Map([['2026-12-22', away]]) }), at('07:00'), null)).toBe('2026-12-23');
    expect(nextRideDay(data(), at('07:00'), '2027-01-04')).toBe('2027-01-04');
    expect(nextRideDay(data({ settings: { ...data().settings, days: [] } }), at('07:00'), null)).toBeNull();
  });
});

describe('the next departure', () => {
  it('is today until the ride home has gone, then the next day with rides', () => {
    expect(nextDepartureDay(data(), { date: '2026-12-22', time: '09:00' }, null)).toBe('2026-12-22');
    expect(nextDepartureDay(data(), { date: '2026-12-22', time: '23:00' }, null)).not.toBe('2026-12-22');
    expect(nextDepartureDay(data(), { date: '2026-12-22', time: '09:00' }, '2027-01-04')).toBe('2027-01-04');
  });
});

describe('changing a day', () => {
  const TOM = '2026-12-23';
  const late = at('21:30');
  it('starts from the day as it is, and asks again for what the office took away', () => {
    expect(draftFor(data(), TOM, at('12:00'))).toEqual(usual);
    const gone = data({ days: new Map([[TOM, { arrival: 'a2', stop: 'home', departure: 'd2' }]]) });
    expect(draftFor(gone, TOM, at('12:00'))).toEqual({ arrival: 'a2', stop: null, departure: undefined });
    expect(draftFor(gone, TOM, late)).toEqual({ arrival: 'a2', stop: 'home', departure: undefined });
    expect(draftFor(data({ week: new Map() }), TOM, at('12:00'))).toEqual({ arrival: undefined, stop: null, departure: undefined });
  });
  it('says what is still missing', () => {
    expect(missingFrom({ arrival: undefined, stop: null, departure: undefined })).toBe('arrival');
    expect(missingFrom({ arrival: 'a2', stop: null, departure: 'd1' })).toBe('stop');
    expect(missingFrom({ arrival: null, stop: null, departure: undefined })).toBe('departure');
    expect(missingFrom(away)).toBeNull();
    expect(toChoice({ arrival: null, stop: 'home', departure: 'd1' })).toEqual({ arrival: null, stop: null, departure: 'd1' });
  });
  it('keeps the usual arrival when “every week” is saved after it closed', () => {
    const changed = data({ days: new Map([[TOM, { arrival: 'a2', stop: 'lala', departure: 'd1' }]]) });
    const pick = { arrival: 'a2', stop: 'lala', departure: null };
    expect(everyWeek(changed, TOM, pick, late)).toEqual({ arrival: 'a1', stop: 'home', departure: null });
    expect(everyWeek(changed, TOM, pick, at('12:00'))).toEqual(pick);
    expect(everyWeek(changed, TOM, away, late)).toEqual(away);
  });
  it('drops only what hasn’t left', () => {
    expect(withoutRides(data(), TOM, at('12:00'))).toEqual(away);
    expect(withoutRides(data(), '2026-12-22', at('12:00'))).toEqual({ ...usual, departure: null });
  });
  it('can be undone until the deadline', () => {
    expect(canUndo(data(), TOM, usual, away, at('12:00'))).toBe(true);
    expect(canUndo(data(), TOM, usual, away, late)).toBe(false);
    expect(canUndo(data(), TOM, usual, { ...usual, departure: null }, late)).toBe(true);
  });
});

it('names days and weeks', () => {
  expect(rideWeek(data().settings, '2026-12-27')).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
  expect(longDate('2026-12-22')).toBe('Tuesday 22 December');
  expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28'].map((date) => dayWord(date, '2026-12-22'))).toEqual(['yesterday', 'today', 'tomorrow', 'Mon 28 Dec']);
  expect([0, 1, 2, 3].map(nth)).toEqual(['1st', '2nd', '3rd', '4th']);
});
