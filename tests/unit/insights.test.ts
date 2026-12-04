import { describe, expect, it } from 'vitest';
import { demandBy, driverScore, exitMessage, exitReasonOf, reportCard, routeProfit } from '@/lib/insights';
import { weeklyDigest } from '@/lib/ops/nightly-messages';

describe('exit question', () => {
  it('writes a message the office can read back', () => {
    const message = exitMessage('price', '  Found a cheaper van ', '2026-12-31');
    expect(message).toBe('Leaving Eagle Elites. Reason: Too expensive. Last day: 2026-12-31. Note: Found a cheaper van');
    expect(exitReasonOf(message)).toBe('price');
    expect(exitReasonOf(exitMessage('timing', '', null))).toBe('timing');
    expect(exitReasonOf('When is the van coming?')).toBeNull();
  });
});

describe('reportCard', () => {
  it('counts one month only', () => {
    const card = reportCard({
      month: '2026-11-01',
      trips: [
        { assignment_date: '2026-11-02', attendance_status: 'present' },
        { assignment_date: '2026-11-03', attendance_status: 'absent' },
        { assignment_date: '2026-11-04', attendance_status: null },
        { assignment_date: '2026-12-01', attendance_status: 'present' },
      ],
      skips: ['2026-11-10', '2026-12-02'],
      strikes: [
        { strike_date: '2026-11-03', points: 1, status: 'active', kind: 'no_show' },
        { strike_date: '2026-11-08', points: 0.5, status: 'active', kind: 'late_cancel' },
        { strike_date: '2026-11-09', points: 1, status: 'forgiven', kind: 'kept_waiting' },
      ],
      limit: 3,
    });
    expect(card).toEqual({ rides: 1, missed: 1, skipped: 1, strikes: 1.5, lateStrikes: 1, underLimit: true });
  });
});

describe('driverScore', () => {
  it('weighs rating 70% and I’m here 30%, and waits for enough data', () => {
    expect(driverScore({ avg: 5, ratings: 10, herePct: 100, tripDays: 20 })).toBe(100);
    expect(driverScore({ avg: 3, ratings: 10, herePct: 50, tripDays: 20 })).toBe(50);
    expect(driverScore({ avg: 5, ratings: 2, herePct: 80, tripDays: 20 })).toBe(80);
    expect(driverScore({ avg: 4, ratings: 5, herePct: 10, tripDays: 2 })).toBe(75);
    expect(driverScore({ avg: 5, ratings: 1, herePct: 100, tripDays: 1 })).toBeNull();
  });
});

describe('routeProfit', () => {
  it('puts fees and van costs on the right route', () => {
    const rows = routeProfit({
      routes: [{ id: 'r1', name: 'Route A' }, { id: 'r2', name: 'Route B' }],
      payments: [{ student_id: 's1', amount: 10000 }, { student_id: 's2', amount: 12000 }, { student_id: 's3', amount: 9000 }],
      studentRoute: new Map([['s1', 'r1'], ['s2', 'r1'], ['s3', null]]),
      expenses: [{ coaster_id: 'v1', amount_pkr: 5000 }, { coaster_id: 'v2', amount_pkr: 3000 }, { coaster_id: null, amount_pkr: 1000 }],
      vanRoute: new Map([['v1', 'r1'], ['v2', 'r2']]),
    });
    expect(rows.map((row) => [row.name, row.students, row.revenue, row.costs, row.margin])).toEqual([
      ['Route A', 2, 22000, 5000, 17000],
      ['Route B', 0, 0, 3000, -3000],
      ['No route', 1, 9000, 1000, 8000],
    ]);
  });
});

describe('demandBy', () => {
  it('groups areas case-insensitively and ignores rejected sign-ups', () => {
    expect(
      demandBy([
        { status: 'active', area: 'G-11' },
        { status: 'pending', area: 'g-11' },
        { status: 'active', area: 'Bahria' },
        { status: 'rejected', area: 'Bahria' },
        { status: 'payment_pending', area: null },
      ]),
    ).toEqual([
      { key: 'G-11', riders: 1, waiting: 1 },
      { key: 'Bahria', riders: 1, waiting: 0 },
      { key: 'Not given', riders: 0, waiting: 1 },
    ]);
  });
});

describe('weeklyDigest', () => {
  it('fits the week in one line', () => {
    const { title, message } = weeklyDigest({
      from: '2026-11-24', to: '2026-11-30', rides: 120, noShows: 3, strikes: 2, avgRating: 4.46, ratings: 40, problems: 1,
      collected: 150000, spent: 42000, unpaid: 0, waitingApplications: 2, leaving: 1,
    });
    expect(title).toBe('Your week');
    expect(message).not.toMatch(/\n/);
    expect(message).toContain('120 rides, 3 no-shows, 2 new strikes.');
    expect(message).toContain('Rating 4.5★ from 40.');
    expect(message).toContain('Everyone has paid.');
    expect(message).toContain('1 student said they are leaving');
  });
});
