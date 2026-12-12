import { vanStatus } from '@/components/admin/today-board';
import { searchAll } from '@/components/admin/global-search';
import { describe, expect, it } from 'vitest';
import { buildChecklist, vansLikelyRunning, type ChecklistInput } from '@/lib/ops/checklist';
import { formatClock, parseOperationsSettings } from '@/lib/settings/operations';
import { skipWindow } from '@/lib/student/days-off';

const base: ChecklistInput = {
  today: '2026-11-30',
  holidayToday: null,
  students: [
    { id: 's1', status: 'active', route_id: 'r1' },
    { id: 's2', status: 'active', route_id: 'r1' },
    { id: 's3', status: 'pending', route_id: 'r1' },
    { id: 's4', status: 'active', route_id: null },
  ],
  todayTrips: [
    { student_id: 's1', coaster_id: 'c1', seat_confirmed: false },
    { student_id: 'x', coaster_id: 'c1', seat_confirmed: true },
  ],
  coasters: [
    { id: 'c1', coaster_number: 'LEA-1', seat_capacity: 1, maintenance_status: 'active' },
    { id: 'c2', coaster_number: 'LEA-2', seat_capacity: 20, maintenance_status: 'maintenance' },
  ],
  drivers: [
    { id: 'd1', full_name: 'Ali', active: true, usual_vehicle_id: 'c1' },
    { id: 'd2', full_name: 'Bilal', active: true, usual_vehicle_id: null },
    { id: 'd3', full_name: 'Old', active: false, usual_vehicle_id: null },
  ],
  applications: [
    { id: 'a1', applied_at: '2026-11-27T00:00:00Z' },
    { id: 'a2', applied_at: '2026-11-29T23:00:00Z' },
  ],
  problems: [
    { id: 'p1', resolved_at: null },
    { id: 'p2', resolved_at: '2026-11-30T03:00:00Z' },
  ],
  failedChecks: 1,
  nowMs: Date.parse('2026-11-30T04:00:00Z'),
};

describe('morning checklist', () => {
  it('lists each problem with the right count', () => {
    const items = Object.fromEntries(buildChecklist(base).map((item) => [item.key, item.count]));
    // Applications are counted in "Needs you", not repeated here.
    expect(items).toEqual({ problems: 1, checks: 1, overfull: 1, 'no-trip': 1, unconfirmed: 1, maintenance: 1, drivers: 1 });
  });

  it('flags routes with active riders but no working vehicle', () => {
    const routes = [
      { id: 'r1', name: 'Wah Cantt' },
      { id: 'r2', name: 'Taxila' },
      { id: 'r3', name: 'Empty' },
    ];
    const input = {
      ...base,
      routes,
      students: [
        { id: 's1', status: 'active', route_id: 'r1' }, // on a van today
        { id: 's5', status: 'active', route_id: 'r2' }, // no van today, and r2's only van is in the shop
      ],
      coasters: [...base.coasters, { id: 'c3', coaster_number: 'LEA-3', maintenance_status: 'maintenance', default_route_id: 'r2' }],
    };
    expect(buildChecklist(input).find((row) => row.key === 'no-vehicle')).toMatchObject({ count: 1, tone: 'urgent', detail: 'Taxila' });
    const fixed = { ...input, coasters: [...base.coasters, { id: 'c4', coaster_number: 'LEA-4', maintenance_status: 'active', default_route_id: 'r2' }] };
    expect(buildChecklist(fixed).some((row) => row.key === 'no-vehicle')).toBe(false);
  });

  it('flags trips nobody is driving, by van', () => {
    const item = buildChecklist({
      ...base,
      todayTrips: [
        { student_id: 's1', coaster_id: 'c1', seat_confirmed: true, driver_id: null },
        { student_id: 's2', coaster_id: 'c1', seat_confirmed: true, driver_id: null },
        { student_id: 'x', coaster_id: 'c2', seat_confirmed: true, driver_id: 'd1' },
      ],
    }).find((row) => row.key === 'no-driver');
    expect(item).toMatchObject({ count: 2, tone: 'urgent', detail: 'LEA-1' });
  });

  it('puts urgent items first and skips rider items on a holiday', () => {
    const items = buildChecklist({ ...base, holidayToday: 'Eid' });
    expect(items[0].tone).toBe('urgent');
    expect(items.some((item) => item.key === 'no-trip' || item.key === 'unconfirmed')).toBe(false);
  });

  it('knows when vans are usually on the road, in Pakistan time', () => {
    expect(vansLikelyRunning(new Date('2026-12-12T02:30:00Z'))).toBe(true); // 7:30 am
    expect(vansLikelyRunning(new Date('2026-12-12T05:30:00Z'))).toBe(false); // 10:30 am
    expect(vansLikelyRunning(new Date('2026-12-12T11:00:00Z'))).toBe(true); // 4:00 pm
    expect(vansLikelyRunning(new Date('2026-12-12T16:00:00Z'))).toBe(false); // 9:00 pm
  });

  it('is empty when all is well', () => {
    expect(
      buildChecklist({ ...base, students: [], todayTrips: [], coasters: [], drivers: [], applications: [], problems: [], failedChecks: 0 }),
    ).toEqual([]);
  });
});

describe('operations settings', () => {
  it('falls back to defaults for bad values', () => {
    expect(parseOperationsSettings({ skip_cutoff: '25:00', auto_plan: 'yes' })).toEqual({ skip_cutoff: '21:00', auto_plan: true, trip_whatsapp: true, wait_minutes: 3, fee_due_day: 2, clean_month_discount_pkr: null, pickup_cutoff: '21:00', return_cutoff: '10:00', late_return_cutoff: '13:20', late_return_from: '14:00' });
    expect(parseOperationsSettings({ skip_cutoff: '20:30', auto_plan: false, trip_whatsapp: false })).toEqual({ skip_cutoff: '20:30', auto_plan: false, trip_whatsapp: false, wait_minutes: 3, fee_due_day: 2, clean_month_discount_pkr: null, pickup_cutoff: '21:00', return_cutoff: '10:00', late_return_cutoff: '13:20', late_return_from: '14:00' });
    expect(parseOperationsSettings({ wait_minutes: 5, fee_due_day: 1, clean_month_discount_pkr: 300 })).toMatchObject({ wait_minutes: 5, fee_due_day: 1, clean_month_discount_pkr: 300 });
    expect(parseOperationsSettings({ wait_minutes: 0, fee_due_day: 31, clean_month_discount_pkr: -5 })).toMatchObject({ wait_minutes: 3, fee_due_day: 2, clean_month_discount_pkr: null });
    expect(parseOperationsSettings({ pickup_cutoff: '18:00', return_cutoff: '9:00', late_return_cutoff: '13:20' })).toMatchObject({ pickup_cutoff: '18:00', return_cutoff: '10:00', late_return_cutoff: '13:20' });
  });

  it('formats a clock time', () => {
    expect(formatClock('21:00')).toBe('9:00 PM');
    expect(formatClock('00:15')).toBe('12:15 AM');
    expect(formatClock('12:00')).toBe('12:00 PM');
  });
});

describe('not-riding window', () => {
  it('covers the next 14 days and locks tomorrow after the cutoff', () => {
    const before = skipWindow('2026-11-30', '20:59', '21:00');
    expect(before).toHaveLength(14);
    expect(before[0]).toEqual({ date: '2026-12-01', locked: false });
    expect(before[13].date).toBe('2026-12-14');
    expect(skipWindow('2026-11-30', '21:00', '21:00')[0].locked).toBe(true);
    expect(skipWindow('2026-11-30', '21:00', '21:00')[1].locked).toBe(false);
  });
});

describe('vanStatus (Today › Vans today)', () => {
  const ev = (leg: 'morning' | 'evening', kind: 'on_the_way' | 'arriving' | 'arrived' | 'problem', at: string, extra: Record<string, unknown> = {}) => ({
    driver_id: 'd1',
    leg,
    kind,
    problem_type: null,
    created_at: `2026-12-03T${at}:00Z`,
    resolved_at: null,
    ...extra,
  });

  it('follows the day from not started to finished', () => {
    expect(vanStatus([]).label).toBe('Not started');
    expect(vanStatus([ev('morning', 'on_the_way', '01:30')])).toMatchObject({ tone: 'info', label: 'Picking up' });
    expect(vanStatus([ev('morning', 'on_the_way', '01:30'), ev('morning', 'arrived', '03:00')])).toMatchObject({ tone: 'good', label: 'Reached campus' });
    expect(vanStatus([ev('morning', 'arrived', '03:00'), ev('evening', 'on_the_way', '10:00')]).label).toBe('Return trip on the road');
    expect(vanStatus([ev('morning', 'arrived', '03:00'), ev('evening', 'arrived', '11:00')]).label).toBe('Day finished');
  });

  it('puts an open problem first, and drops it once resolved', () => {
    const problem = ev('morning', 'problem', '02:00', { problem_type: 'breakdown' });
    expect(vanStatus([ev('morning', 'on_the_way', '01:30'), problem])).toMatchObject({ tone: 'bad', label: 'Vehicle breakdown' });
    expect(vanStatus([ev('morning', 'on_the_way', '01:30'), { ...problem, resolved_at: '2026-12-03T02:30:00Z' }]).label).toBe('Picking up');
  });
});

describe('searchAll (admin search)', () => {
  const students = [
    { id: 's1', full_name: 'Ayesha Khan', email: 'ayesha@example.com', phone: '0300 1234567', fee_status: 'paid', institution: 'FAST' },
    { id: 's2', full_name: 'Bilal Ahmed', email: 'bilal@example.com', phone: null, fee_status: 'unpaid', institution: 'NUST' },
  ];
  const drivers = [{ id: 'd1', full_name: 'Khalid Mehmood', email: 'k@example.com', phone: '03211234567', active: true }];
  const vans = [{ id: 'v1', coaster_number: 'LEA-123' }];

  it('needs two letters and ranks name starts first', () => {
    expect(searchAll('k', students, drivers, vans)).toEqual([]);
    expect(searchAll('kha', students, drivers, vans).map((hit) => hit.id)).toEqual(['d1', 's1']);
  });

  it('finds phones by digits and vans by number', () => {
    expect(searchAll('1234567', students, drivers, vans).map((hit) => hit.id).sort()).toEqual(['d1', 's1']);
    expect(searchAll('lea', students, drivers, vans)[0]).toMatchObject({ kind: 'van', title: 'Van LEA-123' });
  });
});
