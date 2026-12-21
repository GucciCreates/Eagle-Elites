'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CardHead, Glyph, inputClass, Notice, PrimaryButton } from '@/components/student/ui';
import { SwitchCard } from '@/components/onboarding/fields';
import { addDays } from '@/lib/date/pakistan';
import { formatDate } from '@/lib/dashboard/student';
import { feeDate, feeState, nextFeeDay, type FeeFields, type FeeState } from '@/lib/fees';
import { AC_SURCHARGE } from '@/lib/onboarding/pricing';
import type { PaymentSettings } from '@/lib/settings/payment';
import { compressImage, uploadPath, validateUpload } from '@/lib/upload/compress';
import { monthProgress } from '@/lib/student/streak';
import { monthLabel, monthStart } from '@/lib/student/trip-live';
import { FULL_SCORE, WARN_BELOW } from '@/lib/punctuality';
import { formatPkr } from '@/lib/money';

export type PayMethod = 'online' | 'cash';

export type FeeReceipt = {
  id: string;
  fee_month: string;
  amount_pkr: number;
  method: PayMethod;
  /** Cash only: who took it. */
  paid_to: string | null;
  paid_on: string | null;
  transaction_id: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  review_note: string | null;
  created_at: string;
};

/** A payment the office recorded, for one month from period_start. */
export type FeePaid = { fee_month: string; period_start: string | null; amount: number; paid_on: string | null };

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;
const pkr = formatPkr;
const missing = (message?: string) => /does not exist|schema cache|could not find|bucket not found/i.test(message ?? '');

const STATUS = {
  pending: { text: 'Waiting', tone: 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' },
  accepted: { text: 'Paid', tone: 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]' },
  rejected: { text: 'Not accepted', tone: 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]' },
} as const;

export default function PayTab({
  supabase,
  demo,
  studentId,
  today,
  student,
  monthlyFee,
  joining = false,
  pausedForFee = false,
  joinedOn,
  onAc,
  reference,
  settings,
  receipts,
  receiptsReady,
  payments,
  onReceipt,
  say,
  graceDays,
  cleanMonth = null,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  today: string;
  student: FeeFields & { wants_ac?: boolean | null };
  /** The route's price plus AC when chosen. */
  monthlyFee: number | null;
  /** Not approved yet: shows the fee, nothing to pay. */
  joining?: boolean;
  /** The office paused rides until the fee is in. */
  pausedForFee?: boolean;
  joinedOn: string | null;
  /** Saves the AC choice; only offered until the first payment. */
  onAc: (value: boolean) => Promise<void>;
  reference: string | null;
  settings: PaymentSettings;
  receipts: FeeReceipt[];
  receiptsReady: boolean;
  payments: FeePaid[];
  onReceipt: (receipt: FeeReceipt) => void;
  say: Say;
  /** Days to pay after the due date (Setup › Operations). */
  graceDays: number;
  /** This month's score and the clean-month rules; null to hide. */
  cleanMonth?: { score: number; discount: number | null } | null;
}) {
  const fee = feeState(student, today, graceDays);
  const paid = fee.state === 'paid';
  // A receipt is for the month its fee day falls in.
  const dueMonth = monthStart(fee.due ?? today);
  const live = receipts.find((receipt) => receipt.fee_month === dueMonth && receipt.status !== 'rejected');
  const [showForm, setShowForm] = useState(false);
  const [savingAc, setSavingAc] = useState(false);
  const status = feeStatus({ fee, today, joining, pausedForFee, checking: live?.status === 'pending' });
  const waiting = receipts.filter((receipt) => receipt.status === 'pending');
  const canSend = !joining && !paid && receiptsReady && waiting.length < Math.max(1, fee.owed);
  // The newest try for the month that is due, when the office sent it back.
  const refused = live ? undefined : receipts.find((receipt) => receipt.fee_month === dueMonth && receipt.status === 'rejected');
  const history = [
    ...receipts
      .filter((receipt) => receipt.status === 'rejected' || !payments.some((payment) => payment.fee_month === receipt.fee_month))
      .map((receipt) => ({ key: receipt.id, at: receipt.created_at.slice(0, 10), receipt, payment: null })),
    ...payments.map((payment) => ({ key: payment.fee_month, at: payment.paid_on ?? payment.fee_month, receipt: null, payment })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const rows = [
    { label: 'Bank', value: settings.bank_name },
    { label: 'Title', value: settings.account_title },
    ...(settings.account_number ? [{ label: 'Account no.', value: settings.account_number, mono: true }] : []),
    { label: 'IBAN', value: settings.iban, mono: true },
    ...(reference ? [{ label: 'Student ref', value: reference, mono: true, gold: true }] : []),
  ] as { label: string; value: string; mono?: boolean; gold?: boolean }[];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <section aria-label="Fee status" className={`st-card st-rise relative overflow-hidden p-5 ${WALLET[status.tone]}`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="ee-mono text-[14px] uppercase tracking-tight text-[var(--st-muted)]">{status.label}</p>
            <p className={`inline-flex min-h-8 items-center rounded-full border px-3 text-[13.5px] font-medium ${WALLET_PILL[status.tone]}`}>{status.pill}</p>
          </div>
          <p className="mt-3 text-[34px] font-extrabold leading-tight tracking-tight">{monthlyFee != null ? pkr(monthlyFee * Math.max(1, joining ? 1 : fee.owed)) : 'Fee not set yet'}</p>
          {!joining && fee.owed > 1 && monthlyFee != null && <p className="text-[14.5px] text-zinc-300">{fee.owed} months at {pkr(monthlyFee)}</p>}
          {status.text && <p className="mt-1 text-[14.5px] text-zinc-300">{status.text}</p>}
          {!joining && (
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
              <div>
                <dt className="text-[13.5px] text-[var(--st-muted)]">Joined on</dt>
                <dd className="mt-0.5 text-[15.5px] font-semibold">{joinedOn ? feeDate(joinedOn, today) : 'Not set'}</dd>
              </div>
              <div>
                <dt className="text-[13.5px] text-[var(--st-muted)]">{fee.state === 'paid' || fee.state === 'soon' ? 'Next fee' : 'Fee for'}</dt>
                <dd className="mt-0.5 text-[15.5px] font-semibold">{fee.due ? (fee.state === 'paid' || fee.state === 'soon' ? feeDate(fee.due, today) : `${feeDate(fee.due, today)} to ${feeDate(fee.coversTo!, today)}`) : monthLabel(dueMonth)}</dd>
              </div>
            </dl>
          )}
          {live?.status === 'pending' && <Steps receipt={live} />}
          {refused && canSend && (
            <div className="mt-4">
              <Notice tone="error">Not accepted{refused.review_note ? `: ${refused.review_note}` : '.'} Please submit it again.</Notice>
            </div>
          )}
          {canSend && !showForm && (
            <PrimaryButton className="mt-5" onClick={() => setShowForm(true)}>
              <Icon name="wallet" size={19} /> {refused ? 'Submit again' : 'Submit fee'}
            </PrimaryButton>
          )}
        </section>

        {payments.length === 0 && !live && (
          <SwitchCard
            checked={Boolean(student.wants_ac)}
            onChange={(value) => {
              if (savingAc) return;
              setSavingAc(true);
              void onAc(value).finally(() => setSavingAc(false));
            }}
            icon={<Icon name="snow" size={24} />}
            title={<>AC vehicle <span className="whitespace-nowrap">(+ {pkr(AC_SURCHARGE)} a month)</span></>}
            note="You can change this until your first payment."
          />
        )}

        {cleanMonth && !joining && <CleanMonthCard today={today} fee={fee} {...cleanMonth} />}

        {showForm && canSend && (
          <ReceiptForm
            supabase={supabase}
            demo={demo}
            studentId={studentId}
            today={today}
            student={student}
            defaultAmount={monthlyFee}
            receipts={receipts}
            onSent={(receipt) => {
              onReceipt(receipt);
              setShowForm(false);
              say('ok', 'Submitted. The office will check it.');
            }}
            onCancel={() => setShowForm(false)}
          />
        )}

        {!paid && !joining && (
          <section aria-labelledby="how-title" className="st-card st-rise-2 px-4 pb-4 pt-[18px]">
            <h2 id="how-title" className="text-[16px] font-semibold">Bank transfer details</h2>
            <p className="mt-0.5 text-[13.5px] text-[var(--st-muted)]">Bank app, Raast, Easypaisa or JazzCash.</p>
            <dl className="mt-1 divide-y divide-[var(--st-line)]">
              {rows.map((row) => (
                <div key={row.label} className="flex min-h-[72px] items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <dt className="text-[13.5px] text-[var(--st-muted)]">{row.label}</dt>
                    <dd className={`mt-0.5 ${row.mono ? `ee-mono break-words text-[14.5px] tracking-tight sm:text-[15.5px] ${row.gold ? 'text-[var(--st-gold-text)]' : ''}` : 'text-[15.5px] font-semibold'}`}>{row.value}</dd>
                  </div>
                  <CopyChip value={row.value} label={row.label} spaced={!row.mono} />
                </div>
              ))}
            </dl>
            {reference && <p className="mt-1 text-[13px] leading-5 text-[var(--st-muted)]">Put your student ref in the transfer note so we can match it quickly.</p>}
          </section>
        )}
      </div>

      <section aria-labelledby="history-title" className="st-rise-3">
        <h2 id="history-title" className="mb-3 px-1 text-[15px] font-medium text-[var(--st-muted)] lg:mt-1">Payments and receipts</h2>
        <div className="st-card px-4 py-1">
        {history.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--st-muted)]">Your payments will show here.</p>
        ) : (
          <ul className="divide-y divide-[var(--st-line)]">
            {history.map(({ key, receipt, payment }) => {
              const shown = receipt ? STATUS[receipt.status] : STATUS.accepted;
              const from = payment?.period_start ?? (payment ?? receipt)!.fee_month;
              return (
                <li key={key} className="flex min-h-16 items-center gap-3 py-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#262e3b] text-zinc-200">
                    <Icon name={receipt ? 'receipt' : 'wallet'} size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">{payment?.period_start ? `Month from ${feeDate(from, today)}` : monthLabel(from)}</p>
                    <p className="truncate text-xs text-[var(--st-muted)]">
                      {receipt
                        ? receipt.status === 'rejected' && receipt.review_note
                          ? receipt.review_note
                          : `Sent ${formatDate(receipt.created_at)} · ${receipt.method === 'cash' ? `Cash to ${receipt.paid_to}` : receipt.transaction_id}`
                        : payment?.paid_on
                          ? `Paid ${formatDate(payment.paid_on)}`
                          : 'Paid'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="ee-mono text-sm">{pkr(receipt ? receipt.amount_pkr : payment!.amount)}</p>
                    <span className={`mt-1 inline-block rounded-full border border-current/30 px-2.5 py-0.5 text-[12.5px] font-semibold ${shown.tone}`}>{shown.text}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        </div>
      </section>
    </div>
  );
}

/** Where a payment is after it was submitted. */
function Steps({ receipt }: { receipt: FeeReceipt }) {
  const steps = [
    { text: 'Submitted', note: `${formatDate(receipt.created_at)} · ${receipt.method === 'cash' ? `Cash to ${receipt.paid_to}` : 'Online'}`, done: true },
    { text: 'Waiting for approval', note: 'The office is checking it', done: false },
    { text: 'Paid', note: null, done: false },
  ];
  return (
    <ol aria-label="Payment progress" className="mt-4 grid gap-3 border-t border-white/10 pt-4">
      {steps.map((step, index) => (
        <li key={step.text} aria-current={index === 1 ? 'step' : undefined} className="flex items-start gap-3">
          <span aria-hidden="true" className={`mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full border ${step.done ? 'border-transparent bg-[var(--st-good)] text-[#06080c]' : index === 1 ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)]' : 'border-[var(--st-line-strong)]'}`}>
            {step.done && <Icon name="check" size={14} strokeWidth={3} />}
          </span>
          <span className={`text-[15px] font-semibold ${index === 2 ? 'text-[var(--st-muted)]' : ''}`}>
            {step.text}
            {step.note && <span className="block text-[13.5px] font-normal text-[var(--st-muted)]">{step.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** What the fee card says. The pill is the plain status: Paid, Unpaid or Waiting for approval. */
function feeStatus({ fee, today, joining, pausedForFee, checking }: { fee: FeeState; today: string; joining: boolean; pausedForFee: boolean; checking: boolean }): { label: string; pill: string; text: string | null; tone: 'good' | 'gold' | 'red' } {
  const day = (iso: string) => feeDate(iso, today);
  const label = 'Monthly fee';
  if (joining) return { label, pill: 'Nothing to pay now', text: 'You ride first and pay after. Your fee day is the day you start.', tone: 'good' };
  if (checking) return { label, pill: 'Waiting for approval', text: null, tone: 'gold' };
  if (!fee.due || !fee.payBy) return fee.state === 'paid' ? { label, pill: 'Paid', text: 'You are all set.', tone: 'good' } : { label, pill: 'Unpaid', text: 'Pay online or in cash, then submit it here.', tone: 'gold' };
  if (pausedForFee) return { label, pill: 'Unpaid', text: 'Your rides are paused. They start again once this is paid.', tone: 'red' };
  if (fee.state === 'overdue') return { label, pill: 'Unpaid', text: `This was due by ${day(fee.payBy)}. If you need more time, tell the office.`, tone: 'red' };
  if (fee.state === 'due') return { label, pill: 'Unpaid', text: `Pay by ${day(fee.payBy)}.${fee.extended ? ' The office gave you more time.' : ''}`, tone: 'gold' };
  if (!fee.paidUntil) return { label, pill: 'Not due yet', text: `You ride first. Pay by ${day(fee.payBy)}.`, tone: 'good' };
  return { label, pill: 'Paid', text: `Paid until ${day(fee.paidUntil)}.`, tone: fee.state === 'soon' ? 'gold' : 'good' };
}

const WALLET = {
  good: '!border-emerald-400/25 ![background:radial-gradient(ellipse_at_100%_0%,rgba(74,222,128,0.18),transparent_55%),var(--st-card)]',
  gold: '![background:radial-gradient(ellipse_at_92%_0%,rgba(232,187,64,0.26),transparent_52%),var(--st-card)]',
  red: '!border-red-300/25 ![background:radial-gradient(ellipse_at_92%_0%,rgba(248,113,113,0.2),transparent_52%),var(--st-card)]',
} as const;
const WALLET_PILL = {
  good: 'border-emerald-400/50 bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
  gold: 'border-yellow-300/40 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  red: 'border-red-300/40 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
} as const;

/** `spaced` keeps the spaces in a name; account numbers are copied without them. */
function CopyChip({ value, label, spaced = false }: { value: string; label: string; spaced?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(spaced ? value : value.replace(/\s+/g, ''));
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          /* clipboard blocked */
        }
      }}
      className={`st-press flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border bg-[var(--st-raised)] px-3.5 text-[14.5px] font-medium ${copied ? 'border-emerald-300/40 text-[var(--st-good-text)]' : 'border-[var(--st-line-strong)] text-zinc-100'}`}
    >
      {copied ? <Icon name="check" size={16} /> : <Glyph name="copy" size={16} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

const CHOSEN = 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]';

/** Month, cash or online, slip and date. The office approves it. */
function ReceiptForm({
  supabase,
  demo,
  studentId,
  today,
  student,
  defaultAmount,
  receipts,
  onSent,
  onCancel,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  today: string;
  student: FeeFields;
  defaultAmount: number | null;
  receipts: FeeReceipt[];
  onSent: (receipt: FeeReceipt) => void;
  onCancel: () => void;
}) {
  // The month that is due first, then the two after it (catching up or paying ahead).
  const first = student.fee_due_date ?? monthStart(today);
  const start = student.fee_start_date ?? first;
  const second = nextFeeDay(start, first);
  const months = [first, second, nextFeeDay(start, second)].filter((day) => !receipts.some((receipt) => receipt.fee_month === monthStart(day) && receipt.status !== 'rejected'));
  const [from, setFrom] = useState(months[0] ?? first);
  const month = monthStart(from);
  const [amount, setAmount] = useState(defaultAmount ? String(defaultAmount) : '');
  const [method, setMethod] = useState<PayMethod>('online');
  const cash = method === 'cash';
  const [txn, setTxn] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    const rupees = Number(amount);
    if (!Number.isInteger(rupees) || rupees <= 0) return setError('Enter the amount you paid, in rupees.');
    if (cash && paidTo.trim().length < 2) return setError('Write the name of the person you gave the cash to.');
    if (!paidOn || paidOn > today || paidOn < addDays(today, -120)) return setError('Choose the date you paid. It can’t be in the future.');
    if (!cash && txn.trim().length < 4) return setError('Enter the transaction ID from your bank receipt or SMS.');
    if (!cash && !file) return setError('Attach the slip: a screenshot or PDF from your bank app.');
    setSending(true);
    setError('');
    let proofPath: string | null = null;
    if (!demo && file) {
      const upload = await compressImage(file);
      const path = uploadPath(studentId, `fee-${month.slice(0, 7)}`, upload);
      const { error: uploadError } = await supabase.storage.from('fee-receipts').upload(path, upload, { contentType: upload.type });
      if (uploadError) {
        setSending(false);
        return setError(missing(uploadError.message) ? 'Receipts need a quick update on our side. Please send it on WhatsApp for now.' : 'The file did not upload. Check your connection and try again.');
      }
      proofPath = path;
    }
    const row = { student_id: studentId, fee_month: month, amount_pkr: rupees, method, paid_to: cash ? paidTo.trim() : null, paid_on: paidOn, transaction_id: cash ? null : txn.trim(), proof_path: proofPath };
    if (demo) {
      setSending(false);
      return onSent({ id: `demo-${Date.now()}`, ...row, status: 'pending', review_note: null, created_at: new Date().toISOString() });
    }
    const { data, error: insertError } = await supabase.from('fee_receipts').insert(row).select('id, fee_month, amount_pkr, method, paid_to, paid_on, transaction_id, status, review_note, created_at').single();
    setSending(false);
    if (insertError) {
      return setError(
        missing(insertError.message)
          ? 'Receipts need a quick update on our side. Please send it on WhatsApp for now.'
          : /already on another receipt/i.test(insertError.message)
            ? 'This transaction ID is already on another receipt. Check it in your bank app.'
            : /duplicate|unique/i.test(insertError.message)
            ? 'You already submitted that month.'
            : 'Could not send. Please try again.',
      );
    }
    onSent(data as FeeReceipt);
  };

  return (
    <section aria-labelledby="receipt-title" className="st-card st-rise p-5 sm:p-6">
      <CardHead id="receipt-title" title="Submit fee" action={<button type="button" onClick={onCancel} aria-label="Close" className="st-press grid h-10 w-10 place-items-center rounded-full bg-[var(--st-raised)]"><Glyph name="close" size={16} /></button>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <fieldset>
          <legend className="text-sm font-semibold text-zinc-300">Which month?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {months.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={from === value}
                onClick={() => setFrom(value)}
                className={`st-press min-h-14 rounded-2xl border px-3.5 py-2 text-left ${from === value ? CHOSEN : 'border-[var(--st-line-strong)]'}`}
              >
                <span className="block text-[15px] font-semibold">{monthLabel(value)}</span>
                <span className="block text-[13px] text-[var(--st-muted)]">{feeDate(value)} to {feeDate(addDays(nextFeeDay(start, value), -1))}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold text-zinc-300">How did you pay?</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(['online', 'cash'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={method === value}
                onClick={() => {
                  setMethod(value);
                  setError('');
                }}
                className={`st-press flex min-h-14 items-center justify-center gap-2 rounded-2xl border text-[15px] font-semibold ${method === value ? CHOSEN : 'border-[var(--st-line-strong)]'}`}
              >
                <Icon name={value === 'cash' ? 'wallet' : 'phone'} size={18} /> {value === 'cash' ? 'Cash' : 'Online'}
              </button>
            ))}
          </div>
        </fieldset>
        {cash ? (
          <label className="text-sm font-semibold text-zinc-300">
            Who did you give the cash to?
            <input value={paidTo} maxLength={80} autoComplete="off" placeholder="Their full name" onChange={(event) => { setPaidTo(event.target.value); setError(''); }} className={`${inputClass} mt-2`} />
          </label>
        ) : (
          <label className="text-sm font-semibold text-zinc-300">
            Transaction ID
            <input value={txn} maxLength={64} autoComplete="off" onChange={(event) => { setTxn(event.target.value); setError(''); }} className={`${inputClass} ee-mono mt-2`} />
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="min-w-0 text-sm font-semibold text-zinc-300">
            Amount (PKR)
            <input inputMode="numeric" value={amount} onChange={(event) => { setAmount(event.target.value.replace(/\D/g, '').slice(0, 7)); setError(''); }} className={`${inputClass} ee-mono mt-2`} />
          </label>
          <label className="min-w-0 text-sm font-semibold text-zinc-300">
            Date you paid
            <input type="date" value={paidOn} min={addDays(today, -120)} max={today} onChange={(event) => { setPaidOn(event.target.value); setError(''); }} className={`${inputClass} mt-2 [color-scheme:dark]`} />
          </label>
        </div>
        <label className="st-press flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--st-line-strong)] px-4 focus-within:border-[var(--st-gold)] hover:border-yellow-300/40">
          <Glyph name="upload" size={22} className="shrink-0 text-[var(--st-gold)]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{file ? file.name : 'Attach slip'}</span>
            {!file && <span className="block text-[13px] text-[var(--st-muted)]">{cash ? 'Photo of the cash slip, if you got one' : 'Screenshot or PDF from your bank app'}</span>}
          </span>
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={(event) => {
              const picked = event.target.files?.[0] ?? null;
              const problem = picked ? validateUpload(picked) : null;
              setError(problem ?? '');
              setFile(problem ? null : picked);
            }}
          />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <PrimaryButton onClick={() => void send()} disabled={sending} busy={sending}>
          {sending ? 'Submitting…' : 'Submit fee'}
        </PrimaryButton>
      </div>
    </section>
  );
}

/** Progress towards this month's clean-month reward: a score of 70 or more and the fee paid in time. */
function CleanMonthCard({ today, fee, score, discount }: { today: string; fee: FeeState; score: number; discount: number | null }) {
  const month = monthProgress(today);
  const tooLow = score < WARN_BELOW;
  const feeLate = fee.state === 'overdue';
  const lost = tooLow || feeLate;
  const reward = discount ? `${pkr(discount)} off next month’s fee` : 'Clean-month reward';
  const text = tooLow
    ? `Your score is under ${WARN_BELOW}, so no reward this time. A fresh start on the 1st.`
    : feeLate
      ? `The fee wasn't paid in time, so no reward this time. A fresh start next month.`
      : `${reward} if your score stays at ${WARN_BELOW} or more${fee.state === 'paid' || !fee.payBy ? '' : ` and you pay by ${feeDate(fee.payBy)}`}.`;
  const dot = lost ? 'bg-red-400' : score < FULL_SCORE ? 'bg-[var(--st-gold)]' : 'bg-[var(--st-good)]';

  return (
    <section aria-labelledby="clean-title" className="st-card st-rise-2 p-4 pb-[18px]">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
        <h2 id="clean-title" className="text-[16px] font-semibold">
          Clean month perk
          <span className="font-medium text-[var(--st-muted)]">
            {' '}
            · score {score}
          </span>
        </h2>
      </div>
      <div
        role="meter"
        aria-label={lost ? 'Clean month missed' : `Clean month: ${month.left} ${month.left === 1 ? 'day' : 'days'} to go`}
        aria-valuemin={0}
        aria-valuemax={month.days}
        aria-valuenow={month.day}
        className="mt-3.5 h-2.5 overflow-hidden rounded-full bg-white/[0.1]"
      >
        <span className={`block h-full rounded-full ${dot} ${lost ? 'opacity-50' : ''}`} style={{ width: `${Math.round(month.fraction * 100)}%` }} />
      </div>
      <p className="mt-3 flex items-start gap-2 text-[13.5px] leading-5 text-[var(--st-muted)]">
        <Icon name={lost ? 'flag' : 'gift'} size={17} className={`mt-px shrink-0 ${lost ? 'text-[var(--st-bad-text)]' : 'text-[var(--st-good)]'}`} />
        {text}
      </p>
    </section>
  );
}
