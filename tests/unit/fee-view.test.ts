import { describe, expect, it } from 'vitest';
import { feeHistory, feeView, type FeeReceipt } from '../../lib/student/fee-view';

const today = '2026-12-22';
const receipt = (change: Partial<FeeReceipt> = {}): FeeReceipt => ({ id: 'r1', fee_month: '2026-12-01', amount_pkr: 14000, method: 'online', paid_to: null, paid_on: today, status: 'pending', review_note: null, created_at: `${today}T08:00:00Z`, ...change });
const student = { fee_status: 'unpaid', fee_start_date: '2026-10-20', fee_due_date: '2026-12-20', fee_extended_until: null };

describe('fee view', () => {
  it('shows the month that is due, and lets the student send it', () => {
    expect(feeView(student, [], today, 3)).toEqual({ status: 'unpaid', month: '2026-12-01', from: '2026-12-20', to: '2027-01-19', payBy: '2026-12-23', canSend: true, refused: null, more: 0 });
  });
  it('waits for the office once it is sent', () => {
    expect(feeView(student, [receipt()], today, 3)).toMatchObject({ status: 'waiting', canSend: false });
  });
  it('can be sent again when the office said no', () => {
    const refused = receipt({ status: 'rejected', review_note: 'Too blurry' });
    expect(feeView(student, [refused], today, 3)).toMatchObject({ status: 'unpaid', canSend: true, refused });
  });
  it('takes the oldest month first, then the next one', () => {
    const late = { ...student, fee_due_date: '2026-11-20' };
    expect(feeView(late, [], today, 3)).toMatchObject({ month: '2026-11-01', more: 1 });
    expect(feeView(late, [receipt({ fee_month: '2026-11-01' })], today, 3)).toMatchObject({ status: 'unpaid', month: '2026-12-01', from: '2026-12-20', payBy: '2026-12-23', more: 0 });
  });
  it('is paid until the next fee day, and opens three days before it', () => {
    const paid = { ...student, fee_status: 'paid', fee_due_date: '2027-01-20' };
    expect(feeView(paid, [], today, 3)).toMatchObject({ status: 'paid', from: '2027-01-20', canSend: false });
    expect(feeView(paid, [], '2027-01-18', 3)).toMatchObject({ status: 'paid', canSend: true });
  });
  it('is not due yet for someone who hasn’t started', () => {
    expect(feeView({ ...student, fee_start_date: '2027-01-04', fee_due_date: '2027-01-04' }, [], today, 3)).toMatchObject({ status: 'later', canSend: false });
  });
  it('still works without fee dates', () => {
    expect(feeView({ fee_status: 'unpaid' }, [], today, 3)).toMatchObject({ status: 'unpaid', month: '2026-12-01', from: null, to: null, payBy: null, canSend: true });
    expect(feeView({ fee_status: 'paid' }, [], today, 3)).toMatchObject({ status: 'paid', canSend: false });
  });
});

it('lists payments with how they were paid, newest first', () => {
  const list = feeHistory(
    [receipt(), receipt({ id: 'r2', fee_month: '2026-11-01', method: 'cash', paid_to: 'Waleed', status: 'accepted' }), receipt({ id: 'r3', status: 'rejected', paid_on: '2026-12-21' })],
    [{ fee_month: '2026-11-01', amount: 14000, paid_on: '2026-11-21' }, { fee_month: '2026-10-01', amount: 14000, paid_on: null }],
  );
  expect(list.map((entry) => [entry.date, entry.how, entry.status])).toEqual([
    ['2026-12-22', 'Receipt', 'waiting'],
    ['2026-12-21', 'Receipt', 'refused'],
    ['2026-11-21', 'Cash to Waleed', 'paid'],
    ['2026-10-01', 'Recorded by the office', 'paid'],
  ]);
});
