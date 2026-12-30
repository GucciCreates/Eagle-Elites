import { describe, expect, it } from 'vitest';
import { areasFrom, minutesBetween, putIn, readList } from '@/lib/office/stop-list';

const read = (text: string, before = '') => readList(text, before).map((item) => [item.area, item.name, item.time]);

describe('reading a pasted list', () => {
  it('takes the time before or after the name, with areas between', () => {
    expect(read('*Hassan Abdal*\n1. Rose Hall - 8:15 AM\n\u2705 8:17am Abbottabad Morh (1122 Office)\n\nWah Cantt:\n\u2022 KFC Stop (8.24 a.m.)\n8:26 Uppal Chowk', '09:50')).toEqual([
      ['Hassan Abdal', 'Rose Hall', '08:15'],
      ['Hassan Abdal', 'Abbottabad Morh (1122 Office)', '08:17'],
      ['Wah Cantt', 'KFC Stop', '08:24'],
      ['Wah Cantt', 'Uppal Chowk', '08:26'],
    ]);
  });
  it('keeps numbers that belong to the name', () => {
    expect(read('Barrier 3 GT Road Stop 12:05 PM\n26 No Stop: 10:52 AM\nB17 Gate 2 Opposite, GT Road, 9:20 AM\nTaxilla 1122 Wall End Chowk 9:10 AM')).toEqual([
      [null, 'Barrier 3 GT Road Stop', '12:05'],
      [null, '26 No Stop', '10:52'],
      [null, 'B17 Gate 2 Opposite, GT Road', '09:20'],
      [null, 'Taxilla 1122 Wall End Chowk', '09:10'],
    ]);
  });
  it('without AM or PM it is the latest before the arrival', () => {
    expect(read('One 12:05\nTwo 1:02', '13:20')).toEqual([[null, 'One', '12:05'], [null, 'Two', '13:02']]);
    expect(read('One 8:15', '09:50')).toEqual([[null, 'One', '08:15']]);
    expect(read('Morning 6:40\nNoon 12:10')).toEqual([[null, 'Morning', '06:40'], [null, 'Noon', '12:10']]);
  });
  it('a time that can\u2019t be is not a stop', () => {
    expect(read('Somewhere 25:70')).toEqual([]);
    expect(read('')).toEqual([]);
  });
});

describe('the stops while editing', () => {
  const arrival = { id: 'a', kind: 'arrival' as const, time: '09:50', active: true, stops: [{ id: '1', name: 'X, Rose', plain: 'Rose', area: 'Hassan', time: '08:15' }, { id: '2', name: 'KFC', area: 'Wah', time: '08:24' }, { id: '3', name: 'Morh', area: 'hassan', time: '08:30' }] };
  const plain = (areas: ReturnType<typeof areasFrom>) => areas.map((area) => [area.area, ...area.stops.map((stop) => `${stop.id ?? 'new'} ${stop.name} ${stop.time}`)]);
  it('come in areas, moved by the same minutes for another arrival', () => {
    expect(plain(areasFrom(arrival))).toEqual([['Hassan', '1 Rose 08:15', '3 Morh 08:30'], ['Wah', '2 KFC 08:24']]);
    expect(plain(areasFrom(arrival, minutesBetween('09:50', '11:20')))[1]).toEqual(['Wah', '2 KFC 09:54']);
  });
  it('a pasted stop changes its time, or joins the area another arrival gave it', () => {
    const list = [{ area: null, name: 'kfc', time: '08:25' }, { area: null, name: 'Timber', time: '09:14' }, { area: 'Hassan', name: 'New', time: '08:20' }, { area: null, name: 'Nowhere', time: '09:20' }];
    expect(plain(putIn(areasFrom(arrival), list, [{ name: 'timber', area: 'Taxila' }]))).toEqual([['Hassan', '1 Rose 08:15', '3 Morh 08:30', 'new New 08:20'], ['Wah', '2 KFC 08:25'], ['Taxila', 'new Timber 09:14'], ['', 'new Nowhere 09:20']]);
  });
});
