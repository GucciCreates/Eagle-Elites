import { describe, expect, it } from 'vitest';
import { cashBy, namesOf, payRows, type Payer, type Payments, type Waiting } from '@/lib/office/payments';

const payer = (id: string, due: string, start = due): Payer => ({ id, name: id.toUpperCase(), phone: null, university: null, fee: 14000, own_fee: null, fee_start_date: start, fee_due_date: due });
const waiting = (student: string, month: string): Waiting => ({ id: `${student}${month}`, student, name: null, fee: 14000, month, amount: 14000, method: 'cash', paid_to: 'Hammad', paid_on: null, number: null, picture: null, sent_at: '2026-12-08T00:00:00Z', same: null, paid: false });
const list = (students: Payer[], sent: Waiting[] = []): Payments => ({ students, waiting: sent, cash: [], takers: [] });
const plain = (data: Payments) => payRows(data, '2026-12-09', 3).map((row) => [row.student.id, row.view.status, row.owes, row.late]);

describe('who has paid', () => {
  it('counts every month that is due, longest unpaid first', () => {
    expect(plain(list([payer('new', '2026-12-08'), payer('two', '2026-11-05', '2026-10-05'), payer('ok', '2027-01-02', '2026-12-02'), payer('soon', '2026-12-20')]))).toEqual([
      ['two', 'unpaid', 28000, true],
      ['new', 'unpaid', 14000, false],
      ['soon', 'later', 0, false],
      ['ok', 'paid', 0, false],
    ]);
  });
  it('a month that waits to be checked is not owed', () => {
    const two = payer('two', '2026-11-05', '2026-10-05');
    expect(plain(list([two], [waiting('two', '2026-11-01')]))).toEqual([['two', 'unpaid', 14000, true]]);
    expect(plain(list([two], [waiting('two', '2026-11-01'), waiting('two', '2026-12-01')]))).toEqual([['two', 'waiting', 0, false]]);
  });
  it('a student without a fee still shows as not paid', () => {
    expect(plain(list([{ ...payer('x', '2026-12-01'), fee: null }]))).toEqual([['x', 'unpaid', 0, true]]);
  });
});

it('cash is added up per person, however the name was typed', () => {
  const cash = (id: string, paid_to: string, amount: number) => ({ id, name: null, amount, paid_to, paid_on: null });
  expect(cashBy([cash('1', 'Waleed', 9000), cash('2', 'Hammad', 14000), cash('3', ' hammad', 500)]).map((item) => [item.name, item.total, item.payments.length])).toEqual([['Hammad', 14500, 2], ['Waleed', 9000, 1]]);
  expect(namesOf(['Hammad', 'Waleed'], ['hammad ', 'Driver One'])).toEqual(['Hammad', 'Waleed', 'Driver One']);
});
