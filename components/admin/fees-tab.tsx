'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useToaster } from '@/components/ui/toast';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { fetchFeePayments } from '@/lib/admin/queries';
import { feeDate, feeState, type FeeState } from '@/lib/fees';
import { failText } from '@/lib/offline';
import { monthlyFee } from '@/lib/onboarding/pricing';
import { notifyWhatsApp, type NotifyResponse } from '@/lib/whatsapp/client';
import type { FeePayment, Route, Student } from './dashboard-types';
import { Empty, Panel, Pill, pkr, Segmented, shortDate, Stat } from './kit';
import { ghostBtn, input } from './ui';

type View = 'overdue' | 'due' | 'soon' | 'paid';
type Row = { student: Student; fee: FeeState; monthly: number; late: number; paused: boolean; receipt: boolean };
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** "Coming up" looks a week ahead. */
const SOON_DAYS = 7;

/**
 * Money › Fees: every student on their own fee date. Unpaid is the list to act
 * on: the days to pay have passed. Nothing stops by itself; the office gives
 * more time or pauses rides here.
 */
export default function FeesTab({ students, routes, graceDays, onChanged, onWhatsApp, onActivity }: {
  students: Student[];
  routes: Route[];
  graceDays: number;
  /** Reads these students' fee dates again. */
  onChanged: (ids: string[]) => Promise<void>;
  onWhatsApp: (result: NotifyResponse) => void;
  onActivity: (action: string, details: Record<string, unknown>) => void;
}) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();
  const today = getPakistanDate();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [payments, setPayments] = useState<FeePayment[]>([]);
  const [paused, setPaused] = useState<Set<string>>(() => new Set());
  const [receipts, setReceipts] = useState<Set<string>>(() => new Set());
  const [view, setView] = useState<View>('overdue');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const [paid, holds, waiting] = await Promise.all([
      fetchFeePayments(supabase, month),
      supabase.from('seat_pauses').select('student_id').eq('office_hold', 'fee').gte('end_date', today).limit(5000),
      supabase.from('fee_receipts').select('student_id').eq('status', 'pending').limit(1000),
    ]);
    if (paid.data) setPayments(paid.data);
    if (holds.data) setPaused(new Set((holds.data as { student_id: string }[]).map((row) => row.student_id)));
    if (waiting.data) setReceipts(new Set((waiting.data as { student_id: string }[]).map((row) => row.student_id)));
  }, [month, supabase, today]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads when the month changes
    void load();
  }, [load]);

  const rows = useMemo(
    () =>
      students
        .filter((student) => student.status === 'active')
        .map((student): Row => {
          const fee = feeState(student, today, graceDays);
          const price = routes.find((route) => route.id === student.route_id)?.price;
          return {
            student,
            fee,
            monthly: price != null ? monthlyFee(Number(price), Boolean(student.wants_ac)) : 0,
            late: fee.state === 'overdue' && fee.payBy ? daysBetween(fee.payBy, today) : 0,
            paused: paused.has(student.id),
            receipt: receipts.has(student.id),
          };
        })
        .sort((a, b) => (a.fee.due ?? '').localeCompare(b.fee.due ?? '') || a.student.full_name.localeCompare(b.student.full_name)),
    [graceDays, paused, receipts, routes, students, today],
  );
  const viewOf = (row: Row): View => {
    if (row.fee.state === 'overdue' || row.paused) return 'overdue';
    if (row.fee.state === 'due') return 'due';
    return row.fee.due && row.fee.due <= addDays(today, SOON_DAYS) ? 'soon' : 'paid';
  };
  const inView = (key: View) => rows.filter((row) => viewOf(row) === key);
  const shown = inView(view).filter((row) => `${row.student.full_name} ${row.student.email} ${row.student.routes?.name ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const owed = rows.reduce((sum, row) => sum + row.fee.owed * row.monthly, 0);
  const collected = payments.filter((payment) => (payment.paid_on ?? '').startsWith(month)).reduce((sum, payment) => sum + Number(payment.amount), 0);
  const nameOf = (id: string) => students.find((student) => student.id === id)?.full_name ?? 'Student';

  const changed = async (id: string) => {
    await Promise.all([onChanged([id]), load()]);
  };

  const remind = async (list: Row[]) => {
    if (!list.length) return;
    const result = await notifyWhatsApp({
      event: 'announcement_students',
      studentIds: list.map((row) => row.student.id),
      title: 'Transport fee',
      message: 'Your monthly transport fee is due. Open Pay in your dashboard to see the amount and send your receipt. If you have already paid, please reply here.',
    });
    onWhatsApp(result);
  };

  const exportCsv = () => {
    const cell = (value: unknown) => {
      const text = String(value);
      // A name starting with = + - @ would run as a formula in Excel.
      return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
    };
    const paidIn = new Map<string, number>();
    for (const payment of payments) if ((payment.paid_on ?? '').startsWith(month)) paidIn.set(payment.student_id, (paidIn.get(payment.student_id) ?? 0) + Number(payment.amount));
    const csv = [
      ['Student', 'Email', 'University', 'Route', 'Monthly fee PKR', 'Paid until', 'Next due', 'Owes PKR', `Received in ${month} PKR`],
      ...rows.map(({ student, fee, monthly }) => [student.full_name, student.email, student.institution ?? '', student.routes?.name ?? '', monthly, fee.paidUntil ?? '', fee.due ?? '', fee.owed * monthly, paidIn.get(student.id) ?? 0]),
    ]
      .map((line) => line.map(cell).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `eagles-elite-fees-${month}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const EMPTY: Record<View, string> = {
    overdue: 'Nobody is past their days to pay.',
    due: 'No fees are due today.',
    soon: 'No fees come due in the next week.',
    paid: 'Nobody here yet.',
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Unpaid, past the days to pay" value={`${inView('overdue').length}`} tone={inView('overdue').length ? 'text-red-200' : 'text-white'} icon="alert" />
        <Stat label="Due now" value={`${inView('due').length}`} icon="clock" />
        <Stat label="Owed to us today" value={pkr(owed)} icon="wallet" />
        <Stat label={`Received in ${new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}`} value={pkr(collected)} tone="text-emerald-200" icon="receipt" />
      </div>

      <Panel
        id="fees-title"
        eyebrow="Ride first, pay later"
        title="Student fees"
        hint={`Each student pays monthly on the date they started, with ${graceDays} day${graceDays === 1 ? '' : 's'} to pay. Nothing stops by itself: you decide here.`}
        action={
          <button type="button" className={ghostBtn} disabled={!shown.some((row) => !row.receipt) || view === 'paid'} onClick={() => void remind(shown.filter((row) => !row.receipt))}>
            WhatsApp this list
          </button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="Fees"
            value={view}
            onChange={setView}
            options={[
              { key: 'overdue', label: 'Unpaid', count: inView('overdue').length },
              { key: 'due', label: 'Due now', count: inView('due').length },
              { key: 'soon', label: 'Coming up', count: inView('soon').length },
              { key: 'paid', label: 'Paid', count: inView('paid').length },
            ]}
          />
          <input aria-label="Search students" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search students" className={`${input} sm:max-w-56`} />
        </div>
        {shown.length === 0 ? (
          <div className="mt-4">
            <Empty>{search ? 'No student matches this search.' : EMPTY[view]}</Empty>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {shown.slice(0, 200).map((row) => (
              <FeeRow
                key={row.student.id}
                row={row}
                today={today}
                supabase={supabase}
                say={say}
                onChanged={() => changed(row.student.id)}
                onRemind={() => void remind([row])}
                onActivity={onActivity}
              />
            ))}
          </ul>
        )}
        {shown.length > 200 && <p className="mt-3 text-sm text-zinc-400">Showing the first 200. Search to find someone.</p>}
      </Panel>

      <Panel
        id="history-title"
        eyebrow="Counted on the day the money arrived"
        title="Payments"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Month" type="month" value={month} max={today.slice(0, 7)} onChange={(event) => event.target.value && setMonth(event.target.value)} className="min-h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white" />
            <button type="button" onClick={exportCsv} className={ghostBtn}>
              Download CSV
            </button>
          </div>
        }
      >
        {payments.filter((payment) => (payment.paid_on ?? '').startsWith(month)).length === 0 ? (
          <Empty>No payments recorded in this month.</Empty>
        ) : (
          <ul className="divide-y divide-zinc-800">
            {payments
              .filter((payment) => (payment.paid_on ?? '').startsWith(month))
              .map((payment) => (
                <li key={payment.student_id + payment.fee_month} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-zinc-100">{nameOf(payment.student_id)}</p>
                    <p className="text-xs text-zinc-400">For the month from {feeDate(payment.period_start ?? payment.fee_month, today)}</p>
                  </div>
                  <p className="ee-mono shrink-0 text-right text-emerald-300">
                    {pkr(Number(payment.amount))}
                    <span className="block text-xs text-zinc-400">{payment.paid_on ? shortDate(payment.paid_on) : ''}</span>
                  </p>
                </li>
              ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function FeeRow({ row, today, supabase, say, onChanged, onRemind, onActivity }: {
  row: Row;
  today: string;
  supabase: ReturnType<typeof createClient>;
  say: ReturnType<typeof useToaster>;
  onChanged: () => Promise<void>;
  onRemind: () => void;
  onActivity: (action: string, details: Record<string, unknown>) => void;
}) {
  const { student, fee, monthly, late, paused, receipt } = row;
  const [open, setOpen] = useState<'pay' | 'time' | 'date' | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const owes = fee.state === 'due' || fee.state === 'overdue';
  const name = student.full_name || student.email;

  const save = async (work: () => PromiseLike<{ error: { message: string } | null }>, done: string, action: string, details: Record<string, unknown> = {}) => {
    setBusy(true);
    const { error } = await work();
    if (error) say('error', failText('Could not save', error.message));
    else {
      say('ok', done);
      onActivity(action, { student_id: student.id, student_name: name, ...details });
      setOpen(null);
      await onChanged();
    }
    setBusy(false);
  };
  const toggle = (key: 'pay' | 'time' | 'date') => {
    setAmount(String(monthly || ''));
    setDate(key === 'time' ? addDays(fee.payBy && fee.payBy > today ? fee.payBy : today, 7) : (student.fee_start_date ?? today));
    setOpen(open === key ? null : key);
  };

  const when = !fee.due
    ? 'No fee date yet'
    : fee.state === 'overdue'
      ? `Was due ${feeDate(fee.due, today)} · ${late} day${late === 1 ? '' : 's'} late`
      : fee.state === 'due'
        ? `Due ${feeDate(fee.due, today)} · pay by ${feeDate(fee.payBy!, today)}`
        : `${fee.paidUntil ? `Paid until ${feeDate(fee.paidUntil, today)} · next` : 'First'} fee ${feeDate(fee.due, today)}`;
  const small = 'min-h-10 rounded-lg px-3 text-[13px] font-semibold disabled:opacity-40';
  const quiet = `${small} border border-zinc-700 text-zinc-200 hover:border-zinc-500`;
  const field = 'mt-1 block min-h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white';

  return (
    <li className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-medium text-white">{name}</p>
          <p className="text-xs text-zinc-400">{student.routes?.name ?? 'No route'}</p>
          <p className={`mt-1 text-sm ${fee.state === 'overdue' ? 'text-red-200' : owes ? 'text-amber-200' : 'text-zinc-300'}`}>{when}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <p className="ee-mono font-semibold text-white">{pkr(monthly * Math.max(fee.owed, 1))}</p>
          {fee.owed > 1 && <p className="text-xs text-zinc-400">{fee.owed} months</p>}
          {paused && <Pill tone="bad">Rides paused</Pill>}
          {receipt && <Pill tone="warn">Receipt to check</Pill>}
          {fee.extended && owes && <Pill tone="info">{`More time until ${shortDate(fee.payBy!)}`}</Pill>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} aria-expanded={open === 'pay'} onClick={() => toggle('pay')} className={`${small} bg-emerald-500 text-emerald-950`}>
          Mark paid
        </button>
        {owes && (
          <button type="button" disabled={busy} aria-expanded={open === 'time'} onClick={() => toggle('time')} className={quiet}>
            Give more time
          </button>
        )}
        {paused ? (
          <button type="button" disabled={busy} onClick={() => void save(() => supabase.rpc('resume_rides', { p_student: student.id }), `${name} can ride again.`, 'Started rides again')} className={quiet}>
            Start rides again
          </button>
        ) : (
          fee.state === 'overdue' && (
            <button type="button" disabled={busy} onClick={() => void save(() => supabase.rpc('pause_rides_for_fee', { p_student: student.id }), `${name}’s rides pause from tomorrow.`, 'Paused rides for an unpaid fee')} className={`${small} border border-red-400/40 text-red-200`}>
              Pause rides
            </button>
          )
        )}
        {owes && (
          <button type="button" disabled={busy} onClick={onRemind} className={quiet}>
            WhatsApp
          </button>
        )}
        <button type="button" disabled={busy} aria-expanded={open === 'date'} onClick={() => toggle('date')} className={`${small} text-zinc-400 hover:text-white`}>
          Change fee date
        </button>
      </div>
      {open && (
        <form
          className="mt-3 flex flex-wrap items-end gap-3 border-t border-zinc-800 pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (open === 'pay') void save(() => supabase.rpc('record_fee_payment', { p_student: student.id, p_amount: Number(amount) }), `${pkr(Number(amount))} recorded for ${name}.`, 'Recorded a fee payment', { amount: Number(amount) });
            else if (open === 'time') void save(() => supabase.from('profiles').update({ fee_extended_until: date }).eq('id', student.id), `${name} has until ${feeDate(date, today)}.`, 'Gave more time to pay', { until: date });
            else void save(() => supabase.from('profiles').update({ fee_start_date: date }).eq('id', student.id), `${name}’s fee date is changed.`, 'Changed a fee date', { start: date });
          }}
        >
          {open === 'pay' ? (
            <label className="text-xs text-zinc-400">
              Amount received (PKR)
              <input inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 7))} className={`${field} ee-mono w-36`} />
            </label>
          ) : (
            <label className="text-xs text-zinc-400">
              {open === 'time' ? 'Can pay until' : 'Fees start from'}
              <input type="date" value={date} min={open === 'time' ? today : undefined} onChange={(event) => setDate(event.target.value)} className={field} />
            </label>
          )}
          <button type="submit" disabled={busy || (open === 'pay' ? !Number(amount) : !date)} className={`${small} min-h-11 bg-yellow-400 text-black`}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <p className="basis-full text-xs text-zinc-400">
            {open === 'pay'
              ? fee.due && fee.coversTo
                ? `Pays for ${feeDate(fee.due, today)} to ${feeDate(fee.coversTo, today)}.${fee.owed > 1 ? ' Record the other months after this one.' : ''}`
                : 'Records this month’s fee.'
              : open === 'time'
                ? 'Their due date stays the same. They just won’t show as unpaid until then.'
                : 'Use the day they started riding. Months already paid stay paid.'}
          </p>
        </form>
      )}
    </li>
  );
}
