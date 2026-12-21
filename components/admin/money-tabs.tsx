'use client';

import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CostBreakdown, MonthTiles, useMonthMoney } from './month-money';
import { createClient } from '@/lib/supabase/client';
import { institutionLogo } from '@/lib/public/institutions';
import { getPakistanDate } from '@/lib/date/pakistan';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, type OperationsSettings } from '@/lib/settings/operations';
import { isCleanMonth, monthScore, WARN_BELOW, type Strike } from '@/lib/punctuality';
import { Empty, missingTable, monthLabel, NeedsUpdate, Panel, Pill, pkr, PrivatePhoto, Segmented, shortDate, Stat, timeOf, useAdminId } from './kit';
import { ghostBtn, input, label, panel } from './ui';
import { useToaster } from '@/components/ui/toast';
import { monthlyFee } from '@/lib/onboarding/pricing';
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
  method: 'online' | 'cash';
  paid_to: string | null;
  paid_on: string | null;
  transaction_id: string | null;
  proof_path: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  review_note: string | null;
  created_at: string;
  profiles: { full_name: string; institution?: string | null; fee_due_date: string | null; payment_reference?: string | null; wants_ac?: boolean | null; routes: { name: string; price: number | null } | null } | null;
};

/**
 * Money › Receipts: payments students send under Fees, online or cash.
 * Accepting one records the payment for its month, on the day it was paid,
 * and moves the student's fee date on.
 */
export function ReceiptsTab({ onPaid }: { onPaid?: (studentId: string) => void }) {
  const [supabase] = useState(() => createClient());
  const adminId = useAdminId(supabase);
  const [rows, setRows] = useState<Receipt[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [view, setView] = useState<'pending' | 'done'>('pending');
  /** The receipt someone opened; computers show the first one until then. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const money = useMonthMoney(supabase, thisMonth(), version);
  const [busy, setBusy] = useState<string | null>(null);
  const say = useToaster();

  useEffect(() => {
    void supabase
      .from('fee_receipts')
      .select('id, student_id, fee_month, amount_pkr, method, paid_to, paid_on, transaction_id, proof_path, status, review_note, created_at, profiles(full_name, institution, fee_due_date, payment_reference, wants_ac, routes(name, price))')
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (error) {
          setReady(missingTable(error.message) ? false : true);
          if (!missingTable(error.message)) say('error', `Could not load receipts: ${error.message}`);
          return;
        }
        setRows((data ?? []) as unknown as Receipt[]);
        setReady(true);
      });
  }, [say, supabase]);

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
    if (status === 'accepted') onPaid?.(receipt.student_id);
    setBusy(null);
    setVersion((value) => value + 1);
    setOpenId(null);
    setRows((list) =>
      list.map((row) =>
        row.id === receipt.id
          ? { ...row, status, review_note: note.trim() || null }
          : row,
      ),
    );
    if (!quiet) say('ok', status === 'accepted' ? `Accepted. ${monthLabel(receipt.fee_month)} is paid.` : 'Rejected. The student can send a new one.');
    return true;
  };

  const checksFor = useMemo(() => {
    const flat = rows.map((row) => ({
      id: row.id,
      student_id: row.student_id,
      fee_month: row.fee_month,
      amount_pkr: row.amount_pkr,
      method: row.method,
      paid_to: row.paid_to,
      transaction_id: row.transaction_id,
      proof_path: row.proof_path,
      status: row.status,
      due_date: row.profiles?.fee_due_date ?? null,
      route_fee: row.profiles?.routes?.price != null ? monthlyFee(Number(row.profiles.routes.price), Boolean(row.profiles.wants_ac)) : null,
    }));
    return new Map(flat.map((row) => [row.id, receiptChecks(row, flat)]));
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
  const selected = shown.find((row) => row.id === openId) ?? shown[0] ?? null;
  const closeReceipt = () => setOpenId(null);

  return (
    <div className="space-y-4">
      <MonthTiles money={money} month={thisMonth()} pending={{ count: pending.length, amount: pending.reduce((sum, row) => sum + row.amount_pkr, 0) }} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="receipts-title" className={`${panel} p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="receipts-title" className="text-[15px] font-semibold text-white">
              {view === 'pending' ? `Payments to check (${pending.length})` : 'Checked receipts'}
            </h2>
            <Segmented label="Receipts" value={view} onChange={(next) => { setView(next); setOpenId(null); }} options={[{ key: 'pending', label: 'To check' }, { key: 'done', label: 'Checked' }]} />
          </div>
          <div className="mt-4">
            {ready === null ? (
              <p className="text-sm text-zinc-400">Loading…</p>
            ) : shown.length === 0 ? (
              <Empty>{view === 'pending' ? 'No receipts to check.' : 'Nothing checked yet.'}</Empty>
            ) : (
              <>
                {view === 'pending' && cleanPending.length > 1 && (
                  <div className="mb-3 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-zinc-200">
                        <span className="font-semibold text-white">{cleanPending.length}</span> receipts pass every check.
                      </p>
                      {!batchOpen && (
                        <button type="button" onClick={() => setBatchOpen(true)} className="min-h-10 rounded-lg bg-emerald-500/15 px-3.5 text-[13px] font-semibold text-emerald-200">
                          Accept all {cleanPending.length}…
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
                          <button type="button" disabled={batching} onClick={() => void acceptClean(cleanPending)} className="min-h-11 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-emerald-950 disabled:opacity-50">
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
                <ul className="grid gap-2.5">
                  {shown.map((receipt) => (
                    <ReceiptRow key={receipt.id} receipt={receipt} checks={checksFor.get(receipt.id) ?? []} on={selected?.id === receipt.id} onOpen={() => setOpenId(receipt.id)} />
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        <div className="space-y-4 xl:sticky xl:top-4">
          {selected && (
            <ReceiptPreview
              key={selected.id}
              supabase={supabase}
              receipt={selected}
              checks={checksFor.get(selected.id) ?? []}
              busy={busy === selected.id || batching}
              open={openId !== null}
              onClose={closeReceipt}
              onReview={(status, note) => void review(selected, status, note)}
            />
          )}
          <CostBreakdown money={money} month={thisMonth()} />
        </div>
      </div>
    </div>
  );
}

const CHECK_BADGE: Record<ReceiptCheck['key'], [pass: string | null, fail: string]> = {
  amount: ['Amount match ✓', 'Amount differs'],
  unique: ['Unique TXN ✓', 'TXN used before'],
  month: [null, 'Other month'],
  photo: [null, 'No screenshot'],
  unpaid: [null, 'Already paid'],
  cash: [null, 'Cash: confirm it'],
};
const sentAt = (iso: string) => `${shortDate(iso)}, ${timeOf(iso)}`;

/** The rider's university, when there's a logo for it. */
function CampusLogo({ name, size }: { name: string | null | undefined; size: number }) {
  const logo = name ? institutionLogo(name) : null;
  // eslint-disable-next-line @next/next/no-img-element -- small, already sized university logo
  return logo ? <img src={logo} alt="" width={size} height={size} style={{ width: size, height: size }} className="shrink-0 rounded-full bg-[#fff] object-contain p-0.5" /> : null;
}

/** One receipt in the queue. Choosing it opens the screenshot and the checks. */
function ReceiptRow({ receipt, checks, on, onOpen }: { receipt: Receipt; checks: ReceiptCheck[]; on: boolean; onOpen: () => void }) {
  const badge = 'rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none';
  return (
    <li>
      <button type="button" aria-pressed={on} onClick={onOpen} className={`block w-full rounded-xl border p-3.5 text-left transition border-zinc-800 bg-zinc-950/60 ${on ? 'ee-picked' : 'hover:border-zinc-600'}`}>
        <span className="flex items-center justify-between gap-3">
          <CampusLogo name={receipt.profiles?.institution} size={36} />
          <span className="min-w-0 flex-1 text-[15px] font-bold text-white">
            <span className="break-words">{receipt.profiles?.full_name ?? 'Student'}</span> · <span className="ee-mono whitespace-nowrap">{pkr(receipt.amount_pkr)}</span>
          </span>
          {receipt.status !== 'pending' ? (
            <Pill tone={receipt.status === 'accepted' ? 'good' : 'bad'}>{receipt.status === 'accepted' ? 'Accepted' : 'Rejected'}</Pill>
          ) : (
            on && <span className="hidden shrink-0 rounded-full bg-yellow-400 px-2.5 py-1 text-[12px] font-bold leading-none text-black xl:block">Open</span>
          )}
        </span>
        <span className="mt-1 block text-xs text-zinc-400">
          {receipt.method === 'cash' ? <>Cash to <span className="text-zinc-200">{receipt.paid_to}</span></> : <>TXN <span className="ee-mono">{receipt.transaction_id}</span></>} · {sentAt(receipt.created_at)}
        </span>
        {receipt.status === 'pending' && (
          <span className="mt-2.5 flex flex-wrap gap-1.5">
            {checks.map((check) => {
              const [pass, fail] = CHECK_BADGE[check.key];
              if (check.ok) return pass && <span key={check.key} className={`${badge} bg-emerald-500/10 text-emerald-200`}>{pass}</span>;
              return (
                <span key={check.key} className={`${badge} bg-amber-400/10 text-amber-200`}>
                  {fail}
                </span>
              );
            })}
          </span>
        )}
      </button>
    </li>
  );
}

/**
 * The screenshot beside what the app could check, and the decision. Beside the
 * queue on computers; slides up from the bottom on phones once one is opened.
 */
function ReceiptPreview({ supabase, receipt, checks, busy, open, onClose, onReview }: { supabase: SupabaseClient; receipt: Receipt; checks: ReceiptCheck[]; busy: boolean; open: boolean; onClose: () => void; onReview: (status: 'accepted' | 'rejected', note: string) => void }) {
  const [note, setNote] = useState('');
  const [needsNote, setNeedsNote] = useState(false);
  const name = receipt.profiles?.full_name ?? 'Student';
  const price = receipt.profiles?.routes?.price != null ? monthlyFee(Number(receipt.profiles.routes.price), Boolean(receipt.profiles.wants_ac)) : null;
  const pending = receipt.status === 'pending';
  const reference = receipt.profiles?.payment_reference;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  return (
    <>
      {open && <button type="button" aria-label="Close receipt" onClick={onClose} className="fixed inset-0 z-[45] bg-black/60 xl:hidden" />}
      <section
        aria-labelledby="preview-title"
        className={`${open ? 'fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] rounded-b-none' : 'hidden'} flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 xl:static xl:z-auto xl:flex xl:max-h-none xl:rounded-2xl`}
      >
        <span aria-hidden="true" className="ee-four block h-1.5 shrink-0" />
        <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
          <div className="min-w-0 flex-1">
            <h2 id="preview-title" className="text-[18px] font-extrabold tracking-[-0.02em] text-white">
              <span className="sr-only">Receipt preview, </span>
              {name}
            </h2>
            <p aria-hidden="true" className="ee-mono mt-1 text-[28px] font-extrabold leading-none tracking-[-0.035em] text-white">{pkr(receipt.amount_pkr)}</p>
          </div>
          <CampusLogo name={receipt.profiles?.institution} size={44} />
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-1.5 grid h-9 w-9 place-items-center rounded-lg text-zinc-400 hover:text-white xl:hidden">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="grid min-h-0 gap-4 overflow-y-auto px-4 pb-4 md:grid-cols-2">
          <div className="min-h-32 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
            <PrivatePhoto supabase={supabase} bucket="fee-receipts" path={receipt.proof_path} label={`${name} receipt`} big />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <dl className="grid gap-1 text-[13px]">
              {[
                ['For', monthLabel(receipt.fee_month)],
                ['Amount', `${pkr(receipt.amount_pkr)}${price && price !== receipt.amount_pkr ? ` (monthly fee ${pkr(price)}${receipt.profiles?.wants_ac ? ' with AC' : ''})` : ''}`],
                ...(receipt.method === 'cash' ? [['Cash paid to', receipt.paid_to ?? '—']] : [['Transaction', receipt.transaction_id ?? '—']]),
                ...(receipt.paid_on ? [['Paid on', shortDate(receipt.paid_on)]] : []),
                ...(reference && receipt.method !== 'cash' ? [['Look for reference', reference]] : []),
                ...(receipt.profiles?.routes?.name ? [['Route', receipt.profiles.routes.name]] : []),
              ].map(([term, value]) => (
                <div key={term} className="flex justify-between gap-3">
                  <dt className="shrink-0 text-zinc-400">{term}</dt>
                  <dd className={`min-w-0 break-words text-right text-white ${['For', 'Route', 'Cash paid to', 'Paid on'].includes(term) ? '' : 'ee-mono'}`}>{value}</dd>
                </div>
              ))}
            </dl>
            {pending ? (
              <>
                <div className="border-t border-zinc-800 pt-3">
                  <h3 className="text-[13px] font-semibold text-white">Automatic checks</h3>
                  <ul aria-label="Checks" className="mt-2 grid gap-1.5 text-[13px]">
                    {checks.map((check) => (
                      <li key={check.key} className={`flex items-start gap-2 ${check.ok ? 'text-zinc-300' : 'font-medium text-amber-200'}`}>
                        <Icon name={check.ok ? 'check' : 'alert'} size={15} className={`mt-0.5 shrink-0 ${check.ok ? 'text-emerald-300' : 'text-amber-200'}`} />
                        {check.text}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-zinc-400">{receipt.method === 'cash' ? 'Accept only once the cash is with the office.' : <>Find the transaction in the bank app too. The checks can&apos;t see the bank.</>}</p>
                </div>
                <div>
                  <label className="sr-only" htmlFor="receipt-note">
                    Note for the student
                  </label>
                  <textarea
                    id="receipt-note"
                    rows={2}
                    value={note}
                    maxLength={300}
                    onChange={(event) => {
                      setNote(event.target.value);
                      setNeedsNote(false);
                    }}
                    placeholder="Note for the student (needed to reject)"
                    aria-invalid={needsNote}
                    className={input}
                  />
                  {needsNote && (
                    <p role="alert" className="mt-1 text-xs text-red-200">
                      Tell the student why, so they can send the right one.
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5">
                  <button type="button" disabled={busy} onClick={() => (note.trim().length < 3 ? setNeedsNote(true) : onReview('rejected', note))} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 px-3 text-[15px] font-bold text-red-200 disabled:opacity-50">
                    <Icon name="close" size={15} /> Reject
                  </button>
                  <button type="button" disabled={busy} onClick={() => onReview('accepted', note)} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-yellow-400 px-3 text-[15px] font-bold text-black shadow-[inset_0_-2px_0_rgba(138,98,0,0.28)] disabled:opacity-50">
                    <Icon name="check" size={16} /> Accept & mark paid
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 border-t border-zinc-800 pt-3 text-sm text-zinc-300">
                <Pill tone={receipt.status === 'accepted' ? 'good' : 'bad'}>{receipt.status === 'accepted' ? 'Accepted' : 'Rejected'}</Pill>
                {receipt.review_note && <span className="min-w-0 break-words">{receipt.review_note}</span>}
              </div>
            )}
          </div>
        </div>
      </section>
    </>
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
        setReady(missingTable(expenseRes.error.message) ? false : true);
        if (!missingTable(expenseRes.error.message)) sayExpense('error', `Could not load expenses: ${expenseRes.error.message}`);
        return;
      }
      setRows((expenseRes.data ?? []) as unknown as Expense[]);
      setVehicles((vehicleRes.data ?? []) as Vehicle[]);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [month, sayExpense, supabase]);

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

type Payment = { student_id: string; period_start: string | null; paid_on: string | null };
type StudentRow = { id: string; full_name: string; routes: { name: string } | null };

/**
 * Money › Clean month: students with a score of 70 or more who paid that
 * month's fee within the days to pay. The discount itself is applied by the office.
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
  const sayClean = useToaster();

  useEffect(() => {
    void fetchOperationsSettings(supabase).then(setSettings);
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    const end = shiftMonth(month, 1);
    void Promise.all([
      supabase.from('profiles').select('id, full_name, routes(name)').eq('role', 'student').eq('status', 'active').order('full_name').limit(2000),
      supabase.from('fee_payments').select('student_id, period_start, paid_on').eq('fee_month', month),
      supabase.from('student_strikes').select('student_id, strike_date, points, status').gte('strike_date', month).lt('strike_date', end),
    ]).then(([studentRes, paymentRes, strikeRes]) => {
      if (cancelled) return;
      if (strikeRes.error) {
        setReady(missingTable(strikeRes.error.message) ? false : true);
        if (!missingTable(strikeRes.error.message)) sayClean('error', `Could not load clean-month list: ${strikeRes.error.message}`);
        return;
      }
      setStudents((studentRes.data ?? []) as unknown as StudentRow[]);
      setPayments((paymentRes.data ?? []) as Payment[]);
      setStrikes((strikeRes.data ?? []) as Strike[]);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [month, sayClean, supabase]);

  const graceDays = settings?.fee_grace_days ?? DEFAULT_OPERATIONS_SETTINGS.fee_grace_days;
  const discount = settings?.clean_month_discount_pkr ?? null;

  const list = useMemo(() => {
    const paid = new Map(payments.map((payment) => [payment.student_id, payment]));
    return students.map((student) => {
      const own = strikes.filter((strike) => strike.student_id === student.id);
      const payment = paid.get(student.id) ?? null;
      return { ...student, score: monthScore(own, month), paidOn: payment?.paid_on ?? null, clean: isCleanMonth(own, month, payment, graceDays) };
    });
  }, [graceDays, month, payments, strikes, students]);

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
          The discount amount isn&apos;t set yet. The owner can set it in Setup › Rules. Until then this list only shows who would qualify.
        </p>
      )}
      <Panel
        id="clean-title"
        eyebrow={`Fee paid within ${graceDays} day${graceDays === 1 ? '' : 's'} of their own date · score ${WARN_BELOW} or more`}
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
                    Score {row.score} · {row.paidOn ? `paid ${shortDate(row.paidOn)}` : 'not paid'}
                  </p>
                </div>
                {row.clean ? <Pill tone="good">Clean</Pill> : <Pill tone="muted">No</Pill>}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-[13px] text-zinc-400">
                <tr>
                  <th className="pb-2">Student</th>
                  <th className="pb-2">Score</th>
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
                    <td className="ee-mono py-2.5 text-zinc-200">{row.score}</td>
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
