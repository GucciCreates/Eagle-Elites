import { describe, expect, it } from 'vitest';
import { feeReminderFor, feeState, joinedOn, nextFeeDay } from '@/lib/fees';
import { formatCnic, normalizeCnic, relationPossessive } from '@/lib/cnic';
import { documentLabel, photosIn } from '@/lib/onboarding/documents';
import { seatingCount } from '@/lib/seating';

describe('own fee dates', () => {
  const started = { fee_start_date: '2027-01-15', fee_due_date: '2027-01-15' };
  it('starts on the 15th: pay by the 18th, covers to 14 February', () => {
    expect(feeState(started, '2027-01-15', 3)).toMatchObject({ state: 'due', payBy: '2027-01-18', coversTo: '2027-02-14', paidUntil: null, owed: 1 });
    expect(feeState(started, '2027-01-18', 3).state).toBe('due');
    expect(feeState(started, '2027-01-19', 3).state).toBe('overdue');
  });
  it('is paid until the day before the next date, whenever it was paid', () => {
    expect(feeState({ ...started, fee_due_date: '2027-02-15' }, '2027-01-20', 3)).toMatchObject({ state: 'paid', paidUntil: '2027-02-14', owed: 0 });
    expect(feeState({ ...started, fee_due_date: '2027-02-15' }, '2027-02-12', 3).state).toBe('soon');
  });
  it('counts every month that has come due, and honours more time', () => {
    expect(feeState(started, '2027-03-15', 3)).toMatchObject({ owed: 3, state: 'overdue' });
    expect(feeState({ ...started, fee_extended_until: '2027-01-25' }, '2027-01-25', 3)).toMatchObject({ state: 'due', extended: true, payBy: '2027-01-25' });
  });
  it('uses the last day of short months for the 31st, then the 31st again', () => {
    expect(nextFeeDay('2027-01-31', '2027-01-31')).toBe('2027-02-28');
    expect(nextFeeDay('2027-01-31', '2027-02-28')).toBe('2027-03-31');
  });
  it('reminds three days before, and the day after', () => {
    const due = { fee_start_date: '2027-01-15', fee_due_date: '2027-02-15' };
    expect(['2027-02-12', '2027-02-13', '2027-02-15', '2027-02-16', '2027-02-17'].map((day) => feeReminderFor(due, day))).toEqual(['due', null, null, 'overdue', null]);
    expect(feeReminderFor({ ...due, fee_extended_until: '2027-02-25' }, '2027-02-16')).toBeNull();
    // Reminds the day after an extended deadline passes.
    expect(feeReminderFor({ ...due, fee_extended_until: '2027-02-25' }, '2027-02-26')).toBe('overdue');
  });
  it('shows the day someone joined', () => {
    expect(joinedOn({ fee_start_date: '2027-01-15', approved_at: '2027-01-12T08:00:00Z' })).toBe('2027-01-15');
    // Joined before own fee dates: their fee date is a shared 1st, so the approval day is shown.
    expect(joinedOn({ fee_start_date: '2026-12-01', approved_at: '2026-10-20T08:00:00Z' })).toBe('2026-10-20');
    expect(joinedOn({})).toBeNull();
  });
});

describe('CNIC', () => {
  it('adds the dashes while typing and needs 13 digits', () => {
    expect(formatCnic('611011')).toBe('61101-1');
    expect(formatCnic('6110112345671999')).toBe('61101-1234567-1');
    expect(normalizeCnic('61101 1234567 1')).toBe('61101-1234567-1');
    expect(normalizeCnic('61101-123456')).toBeNull();
  });
  it('names the photos after the guardian', () => {
    expect(documentLabel('guardian_back', 'Mother')).toBe('Mother’s CNIC, back');
    expect(relationPossessive('Other')).toBe('Guardian’s');
    expect(photosIn([{ kind: 'cnic_front', status: 'pending' }, { kind: 'cnic_back', status: 'rejected' }, { kind: 'uni_card', status: 'pending' }])).toBe(1);
  });
});

describe('seatingCount', () => {
  it('counts women and men, and who hasn’t said', () => {
    const of = (...list: (string | null)[]) => seatingCount(list.map((gender) => ({ gender })));
    expect(of('female', 'male', 'male')).toBe('1 woman, 2 men');
    expect(of('female', 'female', null)).toBe('2 women, 0 men, 1 not said');
    expect(of(null)).toBe('');
  });
});
