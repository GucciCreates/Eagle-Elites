import { describe, expect, it } from 'vitest';
import { monthCosts } from '@/lib/admin/month-costs';
import { paddedTime } from '@/lib/dashboard/student';
import { roadDistanceText } from '@/lib/live-van';
import { cutoffSteps } from '@/lib/settings/cutoff-steps';

describe('monthCosts', () => {
  it('counts fuel and repairs once when drivers and Accounting both record them', () => {
    const { total, lines } = monthCosts(
      [{ kind: 'fuel', amount_pkr: 90000 }, { kind: 'repair', amount_pkr: 21000 }, { kind: 'other', amount_pkr: 800 }],
      [{ category: 'Fuel', amount: 91000 }, { category: 'Maintenance', amount: 6500 }, { category: 'Driver Salary', amount: 105000 }, { category: 'Office tea', amount: 200 }],
    );
    expect(Object.fromEntries(lines.map((line) => [line.key, line.amount]))).toEqual({ fuel: 91000, pay: 105000, repair: 21000, other: 1000 });
    expect(total).toBe(218000);
  });
  it('is empty when nothing was recorded', () => {
    expect(monthCosts([], [])).toEqual({ total: 0, lines: [] });
  });
});

describe('cutoffSteps', () => {
  const base = { skip_cutoff: '21:00', pickup_cutoff: '21:00', return_cutoff: '10:00', late_return_cutoff: '13:20', auto_plan: true };
  it('lists the day in order and joins cutoffs at the same time', () => {
    expect(cutoffSteps(base).map((step) => [step.time, step.kind])).toEqual([['10:00', 'return'], ['13:20', 'return'], ['21:00', 'rider'], ['21:30', 'publish']]);
  });
  it('splits them when they differ, and leaves out the plan when it is off', () => {
    expect(cutoffSteps({ ...base, skip_cutoff: '20:00', auto_plan: false }).map((step) => step.time)).toEqual(['10:00', '13:20', '20:00', '21:00']);
  });
});

describe('display text', () => {
  it('pads single-digit hours so stacked times line up', () => {
    expect(paddedTime('07:15')).toMatch(/^07:15/);
    expect(paddedTime('16:30')).toMatch(/^04:30/);
    expect(paddedTime('12:05')).toMatch(/^12:05/);
  });
  it('writes short distances in metres and longer ones in kilometres', () => {
    expect(roadDistanceText(0.01)).toBe('50 m');
    expect(roadDistanceText(0.3)).toMatch(/^\d+ m$/);
    expect(roadDistanceText(5)).toMatch(/^\d+\.\d km$/);
  });
});
