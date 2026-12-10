import { describe, expect, it } from 'vitest';
import { copyableDays } from '@/lib/student/copy-week';

// Mon 14 Dec 2026 … Fri 18 Dec 2026
const next = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
const ride = (day: string, arrival = '07:30:00', departure = '15:00:00') => ({ day_of_week: day, arrival_time: arrival, departure_time: departure, pickup_point_id: 'p1' });
const all = { isHoliday: () => false, isOff: () => false, isOpen: () => true, offers: () => true };

describe('copyableDays', () => {
  it('copies each of this week’s days to the same weekday', () => {
    const { copy } = copyableDays({ ...all, source: [ride('Monday'), ride('Wednesday')], target: [], dates: next });
    expect(copy.map((item) => item.date)).toEqual(['2026-12-14', '2026-12-16']);
  });

  it('leaves booked, holiday, off and closed days alone', () => {
    const source = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((day) => ride(day));
    const { copy } = copyableDays({
      source,
      target: [ride('Monday')],
      dates: next,
      isHoliday: (date) => date === '2026-12-15',
      isOff: (date) => date === '2026-12-16',
      isOpen: (date) => date !== '2026-12-17',
      offers: () => true,
    });
    expect(copy.map((item) => item.date)).toEqual(['2026-12-18']);
  });

  it('lists days where that time is not offered', () => {
    const { copy, notOffered } = copyableDays({ ...all, source: [ride('Friday', '06:00:00')], target: [], dates: next, offers: (_, pickup) => pickup !== '06:00:00' });
    expect(copy).toEqual([]);
    expect(notOffered).toEqual(['2026-12-18']);
  });
});
