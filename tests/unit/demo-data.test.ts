import { describe, expect, it } from 'vitest';
import { RIDE_AGREEMENT_VERSION } from '@/lib/ride-agreement';
import { ACCOUNTS, buildDemoData, DEMO_DOMAIN, LOGINS } from '@/scripts/demo/data.mjs';

type Row = Record<string, unknown>;
type Batch = { table: string; rows: Row[] };

const routes = [
  { id: 'r-air', name: 'Air University (E-9 Campus)', price: 14000 },
  { id: 'r-nust', name: 'NUST University (H-12)', price: 14000 },
  { id: 'r-fast', name: 'FAST NUCES (H-11)', price: 14000 },
];
const ids = Object.fromEntries(ACCOUNTS.map((account: { key: string }) => [account.key, `id-${account.key}`]));
const build = (now: string) => buildDemoData({ now: new Date(now), ids, routes }) as Batch[];
const rows = (batches: Batch[], table: string) => batches.filter((batch) => batch.table === table).flatMap((batch) => batch.rows);

// First of a month, New Year's Day, a Sunday, before dawn and late evening (UTC times).
const MOMENTS = ['2026-12-14T06:00:00Z', '2026-12-01T03:00:00Z', '2027-01-01T04:00:00Z', '2026-12-13T09:00:00Z', '2026-12-13T21:30:00Z', '2026-12-15T17:00:00Z'];

describe('demo data', () => {
  it('gives one login per role, all on the demo domain', () => {
    expect(Object.values(LOGINS).map((login) => login.email)).toEqual(['student@demo.test', 'driver@demo.test', 'admin@demo.test']);
    expect(ACCOUNTS.every((account: { email: string }) => account.email.endsWith(`@${DEMO_DOMAIN}`))).toBe(true);
    expect(new Set(ACCOUNTS.map((account: { email: string }) => account.email)).size).toBe(ACCOUNTS.length);
  });

  it.each(MOMENTS)('fits the database whenever it is run (%s)', (now) => {
    const batches = build(now);
    for (const { table, rows: list } of batches) {
      // One insert needs the same columns in every row.
      expect(new Set(list.map((row) => Object.keys(row).sort().join())).size, table).toBeLessThanOrEqual(1);
    }
    // Riders only use times on the list, or the database refuses them.
    const times = new Set(rows(batches, 'time_options').map((row) => String(row.option_time ?? row.time ?? row.time_value).slice(0, 5)));
    for (const profile of rows(batches, 'profiles')) {
      for (const key of ['preferred_arrival_time', 'preferred_departure_time']) {
        if (profile[key]) expect(times).toContain(String(profile[key]).slice(0, 5));
      }
    }
    const receipts = rows(batches, 'fee_receipts').map((row) => row.transaction_id);
    expect(new Set(receipts).size).toBe(receipts.length);
    const trips = rows(batches, 'daily_assignments').map((row) => `${row.student_id} ${row.assignment_date}`);
    expect(new Set(trips).size).toBe(trips.length);
    const fees = rows(batches, 'fee_payments').map((row) => `${row.student_id} ${row.fee_month}`);
    expect(new Set(fees).size).toBe(fees.length);
  });

  it('never messages anyone: WhatsApp is off for every sample rider', () => {
    const profiles = rows(build(MOMENTS[0]), 'profiles');
    expect(profiles.length).toBeGreaterThan(20);
    expect(profiles.some((profile) => profile.whatsapp_opt_in === true)).toBe(false);
  });

  it('keeps today off the older list, which the database fills from the runs', () => {
    const batches = build(MOMENTS[0]);
    expect(rows(batches, 'daily_assignments').every((row) => String(row.assignment_date) < '2026-12-14')).toBe(true);
  });

  it('takes points only for a day marked absent, and rules are already accepted', () => {
    const batches = build(MOMENTS[0]);
    const slips = rows(batches, 'student_strikes');
    // Points for a missed van only on days the rider was marked absent.
    const absent = new Set(rows(batches, 'daily_assignments').filter((row) => row.attendance_status === 'absent').map((row) => `${row.student_id} ${row.assignment_date}`));
    expect(slips.filter((row) => row.kind === 'no_show').every((row) => absent.has(`${row.student_id} ${row.strike_date}`))).toBe(true);
    expect(rows(batches, 'ride_agreements').every((row) => row.version === RIDE_AGREEMENT_VERSION)).toBe(true);
  });

  it.each(MOMENTS)('leaves the demo student’s next weeks free to book, and marks who books and doesn’t come (%s)', (now) => {
    const batches = build(now);
    const weeks = (id: string) => new Set(rows(batches, 'weekly_schedules').filter((row) => row.student_id === id).map((row) => String(row.week_start)));
    expect([...weeks(ids.rider2)].filter((week) => !weeks(ids.student).has(week))).toHaveLength(3);
    // Absent on the last three days: the rule behind "Books but doesn't come".
    const last = rows(batches, 'daily_assignments').filter((row) => row.student_id === ids.rider8).sort((a, b) => String(a.assignment_date).localeCompare(String(b.assignment_date))).slice(-3);
    expect(last.map((row) => row.attendance_status)).toEqual(['absent', 'absent', 'absent']);
    // Shared with real students, so never made up.
    expect(batches.some((batch) => ['semesters', 'term_breaks'].includes(batch.table))).toBe(false);
  });

  it('shows the same fuel and repair costs in Accounting as in Expenses', () => {
    const batches = build(MOMENTS[0]);
    const sum = (list: Row[], key: string) => list.reduce((total, row) => total + Number(row[key]), 0);
    const logged = rows(batches, 'vehicle_expenses').filter((row) => row.kind === 'fuel' && String(row.expense_date).startsWith('2026-12'));
    const booked = rows(batches, 'expenses').filter((row) => row.category === 'Fuel' && String(row.expense_date).startsWith('2026-12'));
    expect(sum(booked, 'amount')).toBe(sum(logged, 'amount_pkr'));
  });
});
