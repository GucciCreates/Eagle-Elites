'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getPakistanDate } from '@/lib/date/pakistan';
import { fetchOperationsSettings, type OperationsSettings } from '@/lib/settings/operations';
import { countedPoints, formatPoints, isCleanMonth, type Strike } from '@/lib/punctuality';
import { Empty, missingTable, monthLabel, NeedsUpdate, Panel, Pill, pkr, PrivatePhoto, Segmented, shortDate, Stat, useAdminId } from './kit';
import { ghostBtn, input, label } from './ui';
import { useToaster } from '@/components/ui/toast';
import { passesAll, receiptChecks, type ReceiptCheck } from '@/lib/admin/receipts';
import { failText } from '@/lib/offline';

const thisMonth = () => `${getPakistanDate().slice(0, 7)}-01`;
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + by, 1));
  return date.toISOString().slice(0, 10);
};

/* ------------------------------------------------------------------ */
/* Receipts                                                            */
/* ------------------------------------------------------------------ */

type Receipt = {
  id: string;
  student_id: string;
  fee_month: string;
  amount_pkr: number;
  transaction_id: string;
  proof_path: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  review_note: string | null;
  created_at: string;
  profiles: { full_name: string; fee_status: string | null; payment_reference?: string | null; routes: { name: string; price: number | null } | null } | null;
};

/**
 * Money › Receipts: payment screenshots students send from the Pay tab.
 * Accepting this month's receipt marks the student paid, the same as
 * "Mark paid" in Fees (which records the payment).
 */
export function ReceiptsTab({ onPaid }: { onPaid?: (studentId: string) => void }) {
  const [supabase] = useState(() => createClient());
  const adminId = useAdminId(supabase);
  const [rows, setRows] = useState<Receipt[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [view, setView] = useState<'pending' | 'done'>('pending');
  const [busy, setBusy] = useState<string | null>(null);
  const say = useToaster();

  useEffect(() => {
    void supabase
      .from('fee_receipts')
      .select('id, student_id, fee_month, amount_pkr, transaction_id, proof_path, status, review_note, created_at, profiles(full_name, fee_status, payment_reference, routes(name, price))')
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (error) {
          setReady(missingTable(error.message) ? false : null);
          return;
        }
        setRows((data ?? []) as unknown as Receipt[]);
        setReady(true);
      });
  }, [supabase]);

  /** Saves one decision; `quiet` skips the toast (accepting several at once). */
  const review = async (receipt: Receipt, status: 'accepted' | 'rejected', note: string, quiet = false) => {
    setBusy(receipt.id);
    // Only a receipt still waiting: if another admin got there first, say so
    // instead of overwriting their decision.
    const { data: saved, error } = await supabase
      .from('fee_receipts')
      .update({ status, review_note: note.trim() || null, reviewed_by: adminId, reviewed_at: new Date().toISOString() })
      .eq('id', receipt.id)
      .eq('status', 'pending')
      .select('id');
    if (error) {
      setBusy(null);
      if (!quiet) say('error', failText('Could not save', error.message));
      return false;
    }
    if (!saved?.length) {
      setBusy(null);
      if (!quiet) say('warn', 'Someone already decided this receipt. Reload to see it.');
      return false;
    }
    let paidText = '';
    let tone: 'ok' | 'warn' = 'ok';
    if (status === 'accepted' && receipt.fee_month === thisMonth() && receipt.profiles?.fee_status !== 'paid') {
      const { error: paidError } = await supabase.from('profiles').update({ fee_status: 'paid' }).eq('id', receipt.student_id);
      paidText = paidError ? ' Could not mark them paid; use Fees.' : ' Marked paid for this month.';
      if (paidError) tone = 'warn';
      if (!paidError) onPaid?.(receipt.student_id);
    } else if (status === 'accepted' && receipt.fee_month !== thisMonth()) {
      paidText = ` ${monthLabel(receipt.fee_month)} is not this month: record it in Accounting if needed.`;
    }
    setBusy(null);
    setRows((list) =>
      list.map((row) =>
        row.id === receipt.id
          ? { ...row, status, review_note: note.trim() || null, profiles: row.profiles && status === 'accepted' && receipt.fee_month === thisMonth() ? { ...row.profiles, fee_status: 'paid' } : row.profiles }
          : row,
      ),
    );
    if (!quiet) say(tone, `${status === 'accepted' ? 'Accepted.' : 'Rejected. The student can send a new one.'}${paidText}`);
    return tone === 'ok';
  };

  const checksFor = useMemo(() => {
    const flat = rows.map((row) => ({
      id: row.id,
      student_id: row.student_id,
      fee_month: row.fee_month,
      amount_pkr: row.amount_pkr,
      transaction_id: row.transaction_id,
      proof_path: row.proof_path,
      status: row.status,
      fee_status: row.profiles?.fee_status ?? null,
      route_fee: row.profiles?.routes?.price ?? null,
    }));
    return new Map(flat.map((row) => [row.id, receiptChecks(row, flat, thisMonth())]));
  }, [rows]);

  const [batchOpen, setBatchOpen] = useState(false);
  const [batching, setBatching] = useState(false);
  const acceptClean = async (list: Receipt[]) => {
    setBatching(true);
    let done = 0;
    for (const receipt of list) if (await review(receipt, 'accepted', '', true)) done += 1;
    setBatching(false);
    setBatchOpen(false);
    say(done === list.length ? 'ok' : 'warn', done === list.length ? `Accepted ${done}, all marked paid for this month.` : `Accepted ${done} of ${list.length}. Check the rest one by one.`);
  };

  if (ready === false) return <NeedsUpdate what="Payment receipts" />;
  const clean = (row: Receipt) => passesAll(checksFor.get(row.id) ?? []);
  // Receipts that pass every check first: they can be accepted together.
  const pending = rows.filter((row) => row.status === 'pending').sort((a, b) => Number(clean(b)) - Number(clean(a)));
  const cleanPending = pending.filter(clean);
  const shown = view === 'pending' ? pending : rows.filter((row) => row.status !== 'pending');

  return (
    <Panel
      id="receipts-title"
      eyebrow="From the student app"
      title="Payment receipts"
      hint="Check the amount and transaction ID against the bank app before accepting."
      action={<Segmented label="Receipts" value={view} onChange={setView} options={[{ key: 'pending', label: 'To check', count: pending.length }, { key: 'done', label: 'Checked' }]} />}
    >
      {ready === null ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : shown.length === 0 ? (
        <Empty>{view === 'pending' ? 'No receipts to check.' : 'Nothing checked yet.'}</Empty>
      ) : (
        <>
          {view === 'pending' && cleanPending.length > 0 && (
            <div className="mb-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.06] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-200">
                  <span className="font-semibold text-white">{cleanPending.length}</span> {cleanPending.length === 1 ? 'receipt passes' : 'receipts pass'} every check.
                </p>
                {!batchOpen && (
                  <button type="button" onClick={() => setBatchOpen(true)} className="min-h-11 rounded-xl bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-200">
                    Accept {cleanPending.length === 1 ? 'it' : `all ${cleanPending.length}`}…
                  </button>
                )}
              </div>
              {batchOpen && (
                <div className="mt-3 border-t border-emerald-400/15 pt-3">
                  <p className="text-sm text-zinc-300">Find each of these in the bank app first. The checks can&apos;t see the bank.</p>
                  <ul className="mt-2 grid gap-1 text-sm">
                    {cleanPending.map((receipt) => (
                      <li key={receipt.id} className="flex justify-between gap-3">
                        <span className="truncate text-zinc-300">{receipt.profiles?.full_name ?? 'Student'}</span>
                        <span className="ee-mono shrink-0 text-white">
                          {receipt.transaction_id} · {pkr(receipt.amount_pkr)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={batching} onClick={() => void acceptClean(cleanPending)} className="min-h-11 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-emerald-950 disabled:opacity-50">
                      {batching ? 'Accepting…' : `All found in the bank: accept ${cleanPending.length}`}
                    </button>
                    <button type="button" disabled={batching} onClick={() => setBatchOpen(false)} className={ghostBtn}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <ul className="grid gap-3 lg:grid-cols-2">
            {shown.map((receipt) => (
              <ReceiptItem
                key={receipt.id}
                receipt={receipt}
                checks={receipt.status === 'pending' ? (checksFor.get(receipt.id) ?? []) : []}
                busy={busy === receipt.id || batching}
                onReview={(status, note) => void review(receipt, status, note)}
              />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

function ReceiptItem({
  receipt,
  checks,
  busy,
  onReview,
}: {
  receipt: Receipt;
  checks: ReceiptCheck[];
  busy: boolean;
  onReview: (status: 'accepted' | 'rejected', note: string) => void;
}) {
  const [supabase] = useState(() => createClient());
  const [note, setNote] = useState('');
  const price = receipt.profiles?.routes?.price ?? null;
  const mismatch = price !== null && price > 0 && receipt.amount_pkr !== price;
  return (
    <li className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
      <div className="flex gap-3">
        <PrivatePhoto supabase={supabase} bucket="fee-receipts" path={receipt.proof_path} label={`${receipt.profiles?.full_name ?? 'Student'} receipt`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-medium text-white">{receipt.profiles?.full_name ?? 'Student'}</p>
            {receipt.status !== 'pending' && <Pill tone={receipt.status === 'accepted' ? 'good' : 'bad'}>{receipt.status === 'accepted' ? 'Accepted' : 'Rejected'}</Pill>}
          </div>
          <p className="text-xs text-zinc-400">
            {monthLabel(receipt.fee_month)} · sent {shortDate(receipt.created_at)}
            {receipt.profiles?.routes?.name ? ` · ${receipt.profiles.routes.name}` : ''}
          </p>
          <p className="ee-mono mt-1 text-lg font-semibold text-white">{pkr(receipt.amount_pkr)}</p>
          <p className="text-xs text-zinc-300">
            Transaction <span className="ee-mono">{receipt.transaction_id}</span>
            {receipt.profiles?.payment_reference && (
              <>
                {' · '}Their reference <span className="ee-mono text-yellow-200">{receipt.profiles.payment_reference}</span>
              </>
            )}
          </p>
          {mismatch && checks.length === 0 && <p className="mt-1 text-xs text-amber-200">Route fee is {pkr(price ?? 0)}.</p>}
          {checks.length > 0 && (
            <ul aria-label="Checks" className="mt-2 grid gap-0.5 text-xs">
              {checks.map((check) => (
                <li key={check.key} className={check.ok ? 'text-zinc-400' : 'font-semibold text-amber-200'}>
                  <span aria-hidden="true">{check.ok ? '✓ ' : '✗ '}</span>
                  {check.text}
                </li>
              ))}
            </ul>
          )}
          {receipt.review_note && <p className="mt-1 text-xs text-zinc-400">Note: {receipt.review_note}</p>}
        </div>
      </div>
      {receipt.status === 'pending' && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor={`rnote-${receipt.id}`}>
            Note for the student
          </label>
          <input id={`rnote-${receipt.id}`} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Note (needed to reject)" className={`${input} sm:flex-1`} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => onReview('accepted', note)} className="min-h-11 rounded-xl bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-200 disabled:opacity-50">
              Accept
            </button>
            <button type="button" disabled={busy || note.trim().length < 3} onClick={() => onReview('rejected', note)} className="min-h-11 rounded-xl border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 disabled:opacity-50">
              Reject
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Expenses                                                            */
/* ------------------------------------------------------------------ */

type Expense = {
  id: string;
  expense_date: string;
  kind: 'fuel' | 'repair' | 'other';
  amount_pkr: number;
  litres: number | null;
  odometer_km: number | null;
  note: string | null;
  receipt_path: string | null;
  coaster_id: string | null;
  driver_id: string | null;
  coasters: { coaster_number: string } | null;
  drivers: { full_name: string } | null;
};
type Vehicle = { id: string; coaster_number: string };

const KIND_LABEL = { fuel: 'Fuel', repair: 'Repair', other: 'Other' } as const;

/** Money › Expenses: fuel and repairs from drivers, plus anything the office adds. */
export function ExpensesTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const [month, setMonth] = useState(thisMonth);
  const [rows, setRows] = useState<Expense[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [form, setForm] = useState({ date: getPakistanDate(), kind: 'other' as Expense['kind'], amount: '', vehicle: '', note: '' });
  const [saving, setSaving] = useState(false);
  const sayExpense = useToaster();

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      supabase
        .from('vehicle_expenses')
        .select('id, expense_date, kind, amount_pkr, litres, odometer_km, note, receipt_path, coaster_id, driver_id, coasters(coaster_number), drivers(full_name)')
        .gte('expense_date', month)
        .lt('expense_date', shiftMonth(month, 1))
        .order('expense_date', { ascending: false }),
      supabase.from('coasters').select('id, coaster_number').order('coaster_number'),
    ]).then(([expenseRes, vehicleRes]) => {
      if (cancelled) return;
      if (expenseRes.error) {
        setReady(missingTable(expenseRes.error.message) ? false : null);
        return;
      }
      setRows((expenseRes.data ?? []) as unknown as Expense[]);
      setVehicles((vehicleRes.data ?? []) as Vehicle[]);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [month, supabase]);

  const totals = useMemo(() => {
    const byKind = { fuel: 0, repair: 0, other: 0 };
    const byVehicle = new Map<string, { name: string; amount: number; litres: number }>();
    for (const row of rows) {
      byKind[row.kind] += row.amount_pkr;
      const key = row.coasters?.coaster_number ?? 'No vehicle';
      const entry = byVehicle.get(key) ?? { name: key, amount: 0, litres: 0 };
      entry.amount += row.amount_pkr;
      entry.litres += Number(row.litres ?? 0);
      byVehicle.set(key, entry);
    }
    return { byKind, total: byKind.fuel + byKind.repair + byKind.other, byVehicle: [...byVehicle.values()].sort((a, b) => b.amount - a.amount) };
  }, [rows]);

  const add = async () => {
    setSaving(true);
    const { data, error } = await supabase
      .from('vehicle_expenses')
      .insert({ expense_date: form.date, kind: form.kind, amount_pkr: Number(form.amount), coaster_id: form.vehicle || null, note: form.note.trim() || null })
      .select('id, expense_date, kind, amount_pkr, litres, odometer_km, note, receipt_path, coaster_id, driver_id, coasters(coaster_number), drivers(full_name)')
      .single();
    setSaving(false);
    if (error) {
      sayExpense('error', 'Could not save the expense.');
      return;
    }
    if (form.date.slice(0, 7) === month.slice(0, 7)) setRows((list) => [data as unknown as Expense, ...list]);
    setForm((current) => ({ ...current, amount: '', note: '' }));
    sayExpense('ok', 'Expense added.');
  };

  if (ready === false) return <NeedsUpdate what="Expenses" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} className={ghostBtn} aria-label="Previous month">
            ‹
          </button>
          <p className="min-w-40 text-center text-lg font-semibold text-white">{monthLabel(month)}</p>
          <button type="button" disabled={month >= thisMonth()} onClick={() => setMonth((m) => shiftMonth(m, 1))} className={ghostBtn} aria-label="Next month">
            ›
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total" value={pkr(totals.total)} icon="wallet" />
        <Stat label="Fuel" value={pkr(totals.byKind.fuel)} icon="fuel" />
        <Stat label="Repairs" value={pkr(totals.byKind.repair)} icon="wrench" />
        <Stat label="Other" value={pkr(totals.byKind.other)} icon="receipt" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel id="expenses-title" eyebrow={monthLabel(month)} title="Expenses" hint="Drivers log fuel and repairs with a photo from the driver app.">
          {ready === null ? (
            <p className="text-sm text-zinc-500">Loading…</p>
          ) : rows.length === 0 ? (
            <Empty>No expenses this month.</Empty>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {rows.map((row) => (
                <li key={row.id} className="flex items-center gap-3 py-3">
                  <PrivatePhoto supabase={supabase} bucket="expense-receipts" path={row.receipt_path} label={`${KIND_LABEL[row.kind]} receipt`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white">
                      {KIND_LABEL[row.kind]}
                      {row.coasters?.coaster_number ? ` · ${row.coasters.coaster_number}` : ''}
                    </p>
                    <p className="truncate text-xs text-zinc-400">
                      {shortDate(row.expense_date)}
                      {row.drivers?.full_name ? ` · ${row.drivers.full_name}` : ' · Office'}
                      {row.litres ? ` · ${Number(row.litres)} L` : ''}
                      {row.odometer_km ? ` · ${row.odometer_km.toLocaleString()} km` : ''}
                      {row.note ? ` · ${row.note}` : ''}
                    </p>
                  </div>
                  <p className="ee-mono shrink-0 text-sm font-semibold text-white">{pkr(row.amount_pkr)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel id="by-vehicle-title" title="By vehicle">
            {totals.byVehicle.length === 0 ? (
              <Empty>Nothing yet.</Empty>
            ) : (
              <ul className="space-y-3">
                {totals.byVehicle.map((entry) => (
                  <li key={entry.name}>
                    <div className="flex justify-between text-sm">
                      <span className="text-zinc-200">{entry.name}</span>
                      <span className="ee-mono text-white">{pkr(entry.amount)}</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
                      <div className="h-full rounded-full bg-yellow-400" style={{ width: `${(entry.amount / Math.max(totals.total, 1)) * 100}%` }} />
                    </div>
                    {entry.litres > 0 && <p className="mt-1 text-xs text-zinc-500">{entry.litres.toFixed(1)} litres</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {canEdit && (
            <Panel id="add-expense-title" title="Add an expense">
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    <span className={label}>Date</span>
                    <input type="date" value={form.date} max={getPakistanDate()} onChange={(event) => setForm({ ...form, date: event.target.value })} className={input} />
                  </label>
                  <label>
                    <span className={label}>Kind</span>
                    <select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as Expense['kind'] })} className={input}>
                      <option value="fuel">Fuel</option>
                      <option value="repair">Repair</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    <span className={label}>Amount (PKR)</span>
                    <input inputMode="numeric" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value.replace(/\D/g, '').slice(0, 7) })} className={input} />
                  </label>
                  <label>
                    <span className={label}>Vehicle</span>
                    <select value={form.vehicle} onChange={(event) => setForm({ ...form, vehicle: event.target.value })} className={input}>
                      <option value="">None</option>
                      {vehicles.map((vehicle) => (
                        <option key={vehicle.id} value={vehicle.id}>
                          {vehicle.coaster_number}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  <span className={label}>Note</span>
                  <input value={form.note} maxLength={500} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="e.g. Toll tax, parking, wash" className={input} />
                </label>
                <button type="button" disabled={!Number(form.amount) || saving} onClick={() => void add()} className="ee-btn ee-btn-primary">
                  {saving ? 'Saving…' : 'Add expense'}
                </button>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Clean month                                                         */
/* ------------------------------------------------------------------ */

type Payment = { student_id: string; fee_month: string; recorded_at: string };
type StudentRow = { id: string; full_name: string; routes: { name: string } | null };

/**
 * Money › Clean month: students with under 3 strikes in a month who paid that
 * month's fee by the due day. The discount itself is applied by the office.
 */
export function CleanMonthTab() {
  const [supabase] = useState(() => createClient());
  const [month, setMonth] = useState(() => shiftMonth(thisMonth(), -1));
  const [settings, setSettings] = useState<OperationsSettings | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [strikes, setStrikes] = useState<Pick<Strike, 'student_id' | 'strike_date' | 'points' | 'status'>[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void fetchOperationsSettings(supabase).then(setSettings);
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    const end = shiftMonth(month, 1);
    void Promise.all([
      supabase.from('profiles').select('id, full_name, routes(name)').eq('role', 'student').eq('status', 'active').order('full_name').limit(2000),
      supabase.from('fee_payments').select('student_id, fee_month, recorded_at').eq('fee_month', month),
      supabase.from('student_strikes').select('student_id, strike_date, points, status').gte('strike_date', month).lt('strike_date', end),
    ]).then(([studentRes, paymentRes, strikeRes]) => {
      if (cancelled) return;
      if (strikeRes.error) {
        setReady(missingTable(strikeRes.error.message) ? false : null);
        return;
      }
      setStudents((studentRes.data ?? []) as unknown as StudentRow[]);
      setPayments((paymentRes.data ?? []) as Payment[]);
      setStrikes(((strikeRes.data ?? []) as Strike[]).map((row) => ({ ...row, points: Number(row.points) })));
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [month, supabase]);

  const dueDay = settings?.fee_due_day ?? 2;
  const discount = settings?.clean_month_discount_pkr ?? null;

  const list = useMemo(() => {
    const paid = new Map(payments.map((payment) => [payment.student_id, payment.recorded_at.slice(0, 10)]));
    return students.map((student) => {
      const own = strikes.filter((strike) => strike.student_id === student.id);
      const points = own.reduce((sum, strike) => sum + countedPoints(strike), 0);
      const paidOn = paid.get(student.id) ?? null;
      return { ...student, points, paidOn, clean: isCleanMonth(own, month, paidOn, dueDay) };
    });
  }, [dueDay, month, payments, strikes, students]);

  if (ready === false) return <NeedsUpdate what="Clean-month list" />;
  const clean = list.filter((row) => row.clean);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} className={ghostBtn} aria-label="Previous month">
          ‹
        </button>
        <p className="min-w-40 text-center text-lg font-semibold text-white">{monthLabel(month)}</p>
        <button type="button" disabled={month >= thisMonth()} onClick={() => setMonth((m) => shiftMonth(m, 1))} className={ghostBtn} aria-label="Next month">
          ›
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Clean month" value={clean.length} tone="text-emerald-200" icon="star" />
        <Stat label="Active students" value={list.length} icon="users" />
        <Stat label="Discount each" value={discount ? pkr(discount) : 'Not set'} icon="gift" />
        <Stat label="Total discount" value={discount ? pkr(discount * clean.length) : '—'} icon="wallet" />
      </div>
      {!discount && (
        <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">
          The discount amount isn&apos;t set yet. The owner can set it in Setup › Settings. Until then this list only shows who would qualify.
        </p>
      )}
      <Panel
        id="clean-title"
        eyebrow={`Fee paid by the ${dueDay}${dueDay === 1 ? 'st' : dueDay === 2 ? 'nd' : dueDay === 3 ? 'rd' : 'th'} · under 3 strikes`}
        title="Clean month"
        hint="Apply the discount on next month's fee by hand. Nothing here changes fees automatically."
        action={
          clean.length > 0 ? (
            <button
              type="button"
              className={ghostBtn}
              onClick={() => {
                void navigator.clipboard?.writeText(clean.map((row) => row.full_name).join('\n')).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                });
              }}
            >
              {copied ? 'Copied' : 'Copy names'}
            </button>
          ) : undefined
        }
      >
        {ready === null ? (
          <p className="text-sm text-zinc-500">Loading…</p>
        ) : list.length === 0 ? (
          <Empty>No active students.</Empty>
        ) : (
          <>
          <ul className="divide-y divide-zinc-800 sm:hidden">
            {[...list].sort((a, b) => Number(b.clean) - Number(a.clean) || a.full_name.localeCompare(b.full_name)).map((row) => (
              <li key={row.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100">{row.full_name}</p>
                  <p className="text-xs text-zinc-500">
                    {row.points ? formatPoints(row.points) : '0'} strikes · {row.paidOn ? `paid ${shortDate(row.paidOn)}` : 'not paid'}
                  </p>
                </div>
                {row.clean ? <Pill tone="good">Clean</Pill> : <Pill tone="muted">No</Pill>}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-xs uppercase text-zinc-500">
                <tr>
                  <th className="pb-2">Student</th>
                  <th className="pb-2">Strikes</th>
                  <th className="pb-2">Fee paid</th>
                  <th className="pb-2">Clean month</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {[...list].sort((a, b) => Number(b.clean) - Number(a.clean) || a.full_name.localeCompare(b.full_name)).map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 text-zinc-100">
                      {row.full_name}
                      {row.routes?.name && <span className="block text-xs text-zinc-500">{row.routes.name}</span>}
                    </td>
                    <td className="ee-mono py-2.5 text-zinc-200">{row.points ? formatPoints(row.points) : '0'}</td>
                    <td className="py-2.5 text-zinc-300">{row.paidOn ? shortDate(row.paidOn) : 'Not paid'}</td>
                    <td className="py-2.5">{row.clean ? <Pill tone="good">Yes</Pill> : <Pill tone="muted">No</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Panel>
    </div>
  );
}
