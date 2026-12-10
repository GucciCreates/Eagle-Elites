import { describe, expect, it } from 'vitest';
import { normalizeTransaction, passesAll, receiptChecks, type CheckableReceipt } from '@/lib/admin/receipts';

const r = (id: string, patch: Partial<CheckableReceipt> = {}): CheckableReceipt => ({
  id,
  student_id: `s-${id}`,
  fee_month: '2026-12-01',
  amount_pkr: 9500,
  transaction_id: `TXN-${id}`,
  proof_path: `s-${id}/r.jpg`,
  status: 'pending',
  fee_status: 'unpaid',
  route_fee: 9500,
  ...patch,
});

describe('receiptChecks', () => {
  it('passes a clean receipt', () => {
    const one = r('1');
    expect(passesAll(receiptChecks(one, [one, r('2')], '2026-12-01'))).toBe(true);
  });

  it('catches a reused transaction ID, however it is typed', () => {
    const first = r('1', { transaction_id: 'TXN 1234', status: 'accepted' });
    const copy = r('2', { transaction_id: 'txn-1234' });
    const checks = receiptChecks(copy, [first, copy], '2026-12-01');
    expect(checks.find((check) => check.key === 'unique')).toMatchObject({ ok: false, text: 'Same transaction ID as another rider’s receipt' });
    expect(normalizeTransaction('txn-12 34')).toBe('TXN1234');
  });

  it('ignores a rejected receipt with the same ID', () => {
    const rejected = r('1', { transaction_id: 'TXN-9', status: 'rejected' });
    const again = r('2', { transaction_id: 'TXN-9' });
    expect(passesAll(receiptChecks(again, [rejected, again], '2026-12-01'))).toBe(true);
  });

  it('fails on amount, month, photo or an already paid rider', () => {
    const failed = (patch: Partial<CheckableReceipt>) => receiptChecks(r('1', patch), [], '2026-12-01').filter((check) => !check.ok).map((check) => check.key);
    expect(failed({ amount_pkr: 9000 })).toEqual(['amount']);
    expect(failed({ route_fee: null })).toEqual(['amount']);
    expect(failed({ fee_month: '2026-11-01' })).toEqual(['month']);
    expect(failed({ proof_path: null })).toEqual(['photo']);
    expect(failed({ fee_status: 'paid' })).toEqual(['unpaid']);
  });
});
