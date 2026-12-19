import { describe, expect, it } from 'vitest';
import { collectedIn, lastMonths, monthName, nextMonth, periodCosts, routeRevenue } from '@/lib/admin/accounting';
import { fetchAll } from '@/lib/supabase/fetch-all';

describe('accounting sums', () => {
  const route = { id: 'r1', name: 'Wah', price: 9500 };
  const riders = [{ id: 'a', route_id: 'r1', wants_ac: true }, { id: 'b', route_id: 'r1', wants_ac: false }, { id: 'c', route_id: 'r2' }];

  it('expects the AC fee and counts what was really paid that month', () => {
    expect(routeRevenue(route, riders, [{ student_id: 'a', amount: '10000.00', fee_month: '2026-11-01', paid_on: '2026-11-03' }])).toEqual({ expected: 19500, collected: 10000, students: 2, paid: 1, unpaid: 1 });
  });
  it('counts money in the month it arrived, and who paid by the fee that was due', () => {
    const late = { student_id: 'b', amount: 9500, fee_month: '2026-10-01', paid_on: '2026-11-02' };
    const due = { student_id: 'a', amount: 10000, fee_month: '2026-11-01', paid_on: '2026-10-30' };
    expect(routeRevenue(route, riders, [late], [due])).toMatchObject({ collected: 9500, paid: 1, unpaid: 1 });
  });
  it('adds a month from the money that arrived in it', () => {
    const payments = [{ student_id: 'a', amount: 10000, fee_month: '2026-12-01', paid_on: '2026-11-30' }, { student_id: 'b', amount: 9500, fee_month: '2026-11-01', paid_on: '2026-12-01' }];
    expect(collectedIn(payments, '2026-11-01')).toBe(10000);
  });
  it('counts van fuel and office fuel once, and splits shared costs between routes', () => {
    const costs = periodCosts(
      [{ id: 'v', kind: 'fuel', amount_pkr: 30000, expense_date: '2026-12-03' }],
      [{ category: 'Fuel', amount: 20000, route_id: null }, { category: 'Rent', amount: 10000, route_id: 'r1' }],
      ['r1', 'r2'],
    );
    expect(costs.total).toBe(40000);
    expect(costs.forRoute('r1')).toBe(25000);
    expect(costs.forRoute('r2')).toBe(15000);
  });
  it('names months the way Accounting stores them', () => {
    expect(lastMonths('2026-03-31', 3)).toEqual(['2026-03-01', '2026-02-01', '2026-01-01']);
    expect(nextMonth('2026-12-01')).toBe('2027-01-01');
    expect(monthName('2026-12-01')).toBe('December 2026');
  });
});

describe('fetchAll', () => {
  it('reads past the 1,000-row cap a page at a time', async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => i);
    const calls: number[] = [];
    const result = await fetchAll((from, to) => {
      calls.push(from);
      return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
    });
    expect(result.data).toHaveLength(2500);
    expect(calls).toEqual([0, 1000, 2000]);
  });
  it('stops on an error and says so', async () => {
    const result = await fetchAll(() => Promise.resolve({ data: null, error: { message: 'boom' } }));
    expect(result.error?.message).toBe('boom');
  });
});

describe('runsCoverRider', async () => {
  const { runsCoverRider } = await import('@/lib/runs/timetable');
  const stop = (kind: 'stop' | 'campus', placeId: string, time: string | null, position: number) => ({ kind, placeId, time, position, name: placeId });
  const morning = { id: 'm', name: 'M', leg: 'morning' as const, weekdays: [1, 2, 3, 4, 5], active: true, stops: [stop('stop', 'g11', '07:10', 1), stop('campus', 'air', '07:45', 2)] };
  const evening = { id: 'e', name: 'E', leg: 'evening' as const, weekdays: [1, 2, 3, 4, 5], active: true, stops: [stop('campus', 'air', '16:30', 1), stop('stop', 'g11', null, 2)] };
  it('covers a rider whose stop and campus have runs both ways on their days', () => {
    expect(runsCoverRider([morning, evening] as never, 'air', ['g11'])).toBe(true);
  });
  it('not when a leg, a day, a stop or the campus is missing', () => {
    expect(runsCoverRider([morning] as never, 'air', ['g11'])).toBe(false);
    expect(runsCoverRider([morning, evening] as never, 'air', ['g11'], ['Saturday'])).toBe(false);
    expect(runsCoverRider([morning, evening] as never, 'air', ['g11', 'f10'])).toBe(false);
    expect(runsCoverRider([morning, evening] as never, 'air', [])).toBe(false);
    expect(runsCoverRider([morning, evening] as never, null, ['g11'])).toBe(false);
  });
});
