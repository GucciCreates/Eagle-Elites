import { describe, expect, it } from 'vitest';
import { feeTimeliness, noShows, percent, plannedRides, shiftMonth, signupFunnel, signupsIn, signupStage, visitFunnel } from '@/lib/admin/metrics';

describe('signupFunnel', () => {
  const people = [
    { status: 'incomplete' },
    { status: 'incomplete' },
    { status: 'payment_pending' },
    { status: 'pending', applied_at: '2026-12-03T05:00:00Z' },
    { status: 'rejected', applied_at: '2026-11-20T05:00:00Z' },
    { status: 'active', applied_at: '2026-11-02T05:00:00Z' },
    { status: 'paused' },
  ];

  it('places each account at the furthest step it reached', () => {
    expect(people.map(signupStage)).toEqual([0, 0, 1, 2, 2, 3, 3]);
    expect(signupStage({ status: 'payment_pending', applied_at: '2026-11-01T00:00:00Z' })).toBe(2);
  });

  it('counts who reached each step and who stopped there', () => {
    const { rows, rejected } = signupFunnel(people);
    expect(rows.map((row) => row.reached)).toEqual([7, 5, 4, 2]);
    expect(rows.map((row) => row.stuck)).toEqual([2, 1, 1, 2]);
    expect(rejected).toBe(1);
    expect(rows[0].ofPrevious).toBeNull();
    expect(rows[3].ofPrevious).toBe(0.5);
  });

  it('counts applications by Pakistan date, and new accounts only when known', () => {
    expect(signupsIn(people, '2026-12')).toEqual({ started: null, applied: 1 });
    // 23:30 UTC on 30 Nov is already 1 Dec in Pakistan.
    const withStart = [{ status: 'incomplete', created_at: '2026-11-30T23:30:00Z' }, { status: 'active', created_at: '2026-11-10T08:00:00Z' }];
    expect(signupsIn(withStart, '2026-12').started).toBe(1);
  });
});

describe('noShows', () => {
  const strikes = [
    { student_id: 'a', strike_date: '2026-12-01', kind: 'no_show', status: 'active', name: 'Ali' },
    { student_id: 'a', strike_date: '2026-12-04', kind: 'late_cancel', status: 'kept', name: 'Ali' },
    { student_id: 'b', strike_date: '2026-12-02', kind: 'no_show', status: 'forgiven', name: 'Sara' },
    { student_id: 'b', strike_date: '2026-12-02', kind: 'kept_waiting', status: 'active', name: 'Sara' },
    { student_id: 'c', strike_date: '2026-11-28', kind: 'no_show', status: 'active', name: 'Omar' },
  ];

  it('counts no-shows and late cancels, not forgiven ones or other strikes', () => {
    const result = noShows(strikes, '2026-12', 40);
    expect(result).toMatchObject({ noShow: 1, lateCancel: 1, total: 2, rides: 40, rate: 0.05 });
    expect(result.repeat).toEqual([{ student_id: 'a', name: 'Ali', count: 2 }]);
  });

  it('has no rate without planned rides', () => {
    expect(noShows(strikes, '2026-12', 0).rate).toBeNull();
  });

  it('counts planned ride days inside the month and up to today', () => {
    const rows = [
      { week_start: '2026-11-30', day_of_week: 'Monday', morning_departure: '07:00', evening_departure: null }, // 30 Nov
      { week_start: '2026-11-30', day_of_week: 'Tuesday', morning_departure: '07:00', evening_departure: '15:00' }, // 1 Dec
      { week_start: '2026-11-30', day_of_week: 'Wednesday', morning_departure: null, evening_departure: null }, // no times
      { week_start: '2026-12-07', day_of_week: 'Friday', morning_departure: null, evening_departure: '15:00' }, // 11 Dec
    ];
    expect(plannedRides(rows, '2026-12', '2026-12-10')).toBe(1);
    expect(plannedRides(rows, '2026-12', '2026-12-31')).toBe(2);
  });
});

describe('feeTimeliness', () => {
  const start = { fee_start_date: '2026-10-05', fee_due_date: '2026-12-05' };
  const students = [
    { id: 'a', full_name: 'Ali', ...start },
    { id: 'b', full_name: 'Sara', ...start },
    { id: 'c', full_name: 'Omar', ...start },
    { id: 'd', full_name: 'Hina', ...start, fee_start_date: '2026-10-09', fee_due_date: '2026-12-09' },
    { id: 'e', full_name: 'New', fee_start_date: '2027-01-02', fee_due_date: '2027-01-02' },
  ];

  it('counts each rider from their own fee date and the days to pay', () => {
    const result = feeTimeliness({
      students,
      payments: [
        { student_id: 'a', period_start: '2026-12-05', paid_on: '2026-12-08' },
        { student_id: 'b', period_start: '2026-12-05', paid_on: '2026-12-09' },
      ],
      month: '2026-12',
      graceDays: 3,
      today: '2026-12-10',
    });
    expect(result.rows.map((row) => [row.id, row.state])).toEqual([['a', 'on_time'], ['b', 'late'], ['c', 'overdue'], ['d', 'not_due']]);
    expect(result).toMatchObject({ onTime: 1, late: 1, overdue: 1, notDue: 1, lateShare: 2 / 3 });
  });

  it('does not call anyone late while the office has given more time', () => {
    const result = feeTimeliness({ students: [{ ...students[2], fee_extended_until: '2026-12-20' }], payments: [], month: '2026-12', graceDays: 3, today: '2026-12-15' });
    expect(result).toMatchObject({ notDue: 1, overdue: 0, lateShare: null });
  });
});

describe('helpers', () => {
  it('shifts months across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('formats shares', () => {
    expect(percent(0.125)).toBe('13%');
    expect(percent(null)).toBe('—');
  });
});

describe('visitFunnel', () => {
  const visits = [
    { visit_day: '2026-12-01', step: 'home', visit_id: 'a' },
    { visit_day: '2026-12-01', step: 'signup', visit_id: 'a' },
    { visit_day: '2026-12-02', step: 'home', visit_id: 'a' }, // same tab next day: still one visit this month
    { visit_day: '2026-12-03', step: 'home', visit_id: 'b' },
    { visit_day: '2026-12-03', step: 'signup', visit_id: 'c' }, // came straight to sign-up
    { visit_day: '2026-11-30', step: 'home', visit_id: 'd' }, // last month
  ];

  it('counts each tab once per step and keeps the month apart', () => {
    expect(visitFunnel(visits, '2026-12', 1)).toEqual({ site: 3, signup: 2, accounts: 1, toSignup: 2 / 3, toAccount: 0.5 });
  });

  it('has no share without a sign-up date or visits', () => {
    expect(visitFunnel([], '2026-12', null)).toEqual({ site: 0, signup: 0, accounts: null, toSignup: null, toAccount: null });
  });
});
