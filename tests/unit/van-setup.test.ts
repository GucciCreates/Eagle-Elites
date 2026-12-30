import { describe, expect, it } from 'vitest';
import { emptyColumn, ordinal, seatStudents } from '@/lib/office/van-setup';
import type { Rider, Van } from '@/lib/office/trips';

const vans = [['a', 2], ['b', 3]].map(([id, seats]) => ({ id, number: id, type: 'Van', seats, running: true, driver: null, phone: null }) as Van);
const rider = (id: string, university: string, area: string, van: string | null = null): Rider => ({ id, name: id, phone: null, gender: null, university, area, stop: null, time: 't', van, sent: null });
const column = (van: string, universities: string[] = [], areas: string[] = []) => ({ ...emptyColumn(), van, universities, areas });
const plain = (...args: Parameters<typeof seatStudents>) => Object.fromEntries(seatStudents(...args));

describe('who sits in which van', () => {
  it('needs both the university and the area', () => {
    const riders = [rider('1', 'F8', 'Wah'), rider('2', 'F8', 'Taxila'), rider('3', 'NDU', 'Wah')];
    expect(plain(riders, [column('a', ['F8'], ['Wah']), column('b', ['NDU'])], vans)).toEqual({ 1: 'a', 2: null, 3: 'b' });
  });
  it('fills the first van, then the next', () => {
    expect(plain(['1', '2', '3'].map((id) => rider(id, 'F8', 'Wah')), [column('a'), column('b')], vans)).toEqual({ 1: 'a', 2: 'a', 3: 'b' });
  });
  it('leaves a student where the office put them, if that van still suits', () => {
    const riders = [rider('1', 'F8', 'Wah', 'b'), rider('2', 'F8', 'Wah', 'c'), rider('3', 'F8', 'Taxila', 'b')];
    expect(plain(riders, [column('a'), column('b', [], ['Wah'])], vans)).toEqual({ 1: 'b', 2: 'a', 3: 'a' });
  });
  it('shows extras rather than leaving someone out', () => {
    expect(plain(['1', '2', '3'].map((id) => rider(id, 'F8', 'Wah')), [column('a')], vans)).toEqual({ 1: 'a', 2: 'a', 3: 'a' });
  });
  it('a van that is not chosen takes nobody', () => {
    expect(plain([rider('1', 'F8', 'Wah')], [emptyColumn()], vans)).toEqual({ 1: null });
  });
});

it('counts departures in words', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
});
