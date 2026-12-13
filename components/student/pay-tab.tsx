'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CardHead, Glyph, inputClass, Notice, PrimaryButton } from '@/components/student/ui';
import { addDays } from '@/lib/date/pakistan';
import { formatDate, type Payment } from '@/lib/dashboard/student';
import type { PaymentSettings } from '@/lib/settings/payment';
import { compressImage, uploadPath, validateUpload } from '@/lib/upload/compress';
import { monthProgress } from '@/lib/student/streak';
import { monthLabel, monthStart } from '@/lib/student/trip-live';
import { CLEAN_MONTH_MAX_STRIKES, formatPoints } from '@/lib/punctuality';
import { formatPkr } from '@/lib/money';

export type FeeReceipt = {
  id: string;
  fee_month: string;
  amount_pkr: number;
  transaction_id: string;
  status: 'pending' | 'accepted' | 'rejected';
  review_note: string | null;
  created_at: string;
};

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;
const pkr = formatPkr;
const missing = (message?: string) => /does not exist|schema cache|could not find|bucket not found/i.test(message ?? '');

const STATUS = {
  pending: { text: 'Checking', tone: 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' },
  accepted: { text: 'Paid', tone: 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]' },
  rejected: { text: 'Not accepted', tone: 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]' },
} as const;

export default function PayTab({
  supabase,
  demo,
  studentId,
  today,
  paid,
  monthlyFee,
  reference,
  settings,
  receipts,
  receiptsReady,
  payments,
  onReceipt,
  say,
  feeDueDay,
  cleanMonth = null,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  today: string;
  paid: boolean;
  monthlyFee: number | null;
  reference: string | null;
  settings: PaymentSettings;
  receipts: FeeReceipt[];
  receiptsReady: boolean;
  payments: Payment[];
  onReceipt: (receipt: FeeReceipt) => void;
  say: Say;
  /** Day of the month fees are due by (Setup › Operations). */
  feeDueDay: number;
  /** This month's counted strikes and the clean-month rules; null to hide. */
  cleanMonth?: { points: number; dueDay: number; discount: number | null } | null;
}) {
  const thisMonth = monthStart(today);
  const live = receipts.find((receipt) => receipt.fee_month === thisMonth && receipt.status !== 'rejected');
  const [showForm, setShowForm] = useState(false);

  const late = Number(today.slice(8, 10)) > feeDueDay;
  const status = paid
    ? { pill: 'Fees paid', text: 'You are all set for this month.', tone: 'good' as const }
    : live?.status === 'pending'
      ? { pill: 'Checking', text: 'Receipt sent. You will see it here once confirmed.', tone: 'gold' as const }
      : late
        ? { pill: `Late · Was due by ${ordinal(feeDueDay)}`, text: 'Pay by bank transfer, then send us the receipt.', tone: 'red' as const }
        : { pill: `Fee due · Due by ${ordinal(feeDueDay)}`, text: null, tone: 'gold' as const };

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
            <p className="ee-mono text-[14px] uppercase tracking-tight text-[var(--st-muted)]">{monthLabel(thisMonth)}</p>
            <p className={`inline-flex min-h-8 items-center rounded-full border px-3 text-[13.5px] font-medium ${WALLET_PILL[status.tone]}`}>{status.pill}</p>
          </div>
          <p className="mt-3 text-[34px] font-extrabold leading-tight tracking-tight">{monthlyFee != null ? pkr(monthlyFee) : 'Fee not set yet'}</p>
          {status.text && <p className="mt-1 text-[14.5px] text-zinc-300">{status.text}</p>}
          {!paid && !live && receiptsReady && !showForm && (
            <PrimaryButton className="mt-5" onClick={() => setShowForm(true)}>
              <Glyph name="upload" size={19} /> Upload payment receipt
            </PrimaryButton>
          )}
        </section>

        {cleanMonth && <CleanMonthCard today={today} paid={paid} {...cleanMonth} />}

        {showForm && !live && (
          <ReceiptForm
            supabase={supabase}
            demo={demo}
            studentId={studentId}
            today={today}
            defaultAmount={monthlyFee}
            receipts={receipts}
            onSent={(receipt) => {
              onReceipt(receipt);
              setShowForm(false);
              say('ok', 'Receipt sent. We will confirm it soon.');
            }}
            onCancel={() => setShowForm(false)}
          />
        )}

        {!paid && (
          <section aria-labelledby="how-title" className="st-card st-rise-2 px-4 pb-4 pt-[18px]">
            <h2 id="how-title" className="text-[16px] font-semibold">Bank transfer details</h2>
            <p className="mt-0.5 text-[13.5px] text-[var(--st-muted)]">Bank app, Raast, Easypaisa or JazzCash.</p>
            <dl className="mt-1 divide-y divide-[var(--st-line)]">
              {rows.map((row) => (
                <div key={row.label} className="flex min-h-[72px] items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <dt className="text-[13.5px] text-[var(--st-muted)]">{row.label}</dt>
                    <dd className={`mt-0.5 ${row.mono ? `ee-mono break-words text-[14.5px] tracking-tight sm:text-[15.5px] ${row.gold ? 'text-[var(--st-gold)]' : ''}` : 'text-[15.5px] font-semibold'}`}>{row.value}</dd>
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
        <h2 id="history-title" className="mb-3 px-1 text-[15px] font-medium text-[var(--st-muted)] lg:mt-1">Recent receipts</h2>
        <div className="st-card px-4 py-1">
        {receipts.length === 0 && payments.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--st-muted)]">Your payments will show here.</p>
        ) : (
          <ul className="divide-y divide-[var(--st-line)]">
            {receipts.map((receipt) => (
              <li key={receipt.id} className="flex min-h-16 items-center gap-3 py-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#262e3b] text-zinc-200">
                  <Icon name="receipt" size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{monthLabel(receipt.fee_month)}</p>
                  <p className="truncate text-xs text-[var(--st-muted)]">
                    {receipt.status === 'rejected' && receipt.review_note ? receipt.review_note : `Sent ${formatDate(receipt.created_at)} · ${receipt.transaction_id}`}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="ee-mono text-sm">{pkr(receipt.amount_pkr)}</p>
                  {(() => {
                    // The office can mark a month paid before it reviews the receipt; don't show "Checking" next to "Fees paid".
                    const shown = STATUS[paid && receipt.fee_month === thisMonth && receipt.status === 'pending' ? 'accepted' : receipt.status];
                    return <span className={`mt-1 inline-block rounded-full border border-current/30 px-2.5 py-0.5 text-[12.5px] font-semibold ${shown.tone}`}>{shown.text}</span>;
                  })()}
                </div>
              </li>
            ))}
            {payments.map((payment) => (
              <li key={payment.id} className="flex min-h-16 items-center gap-3 py-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#262e3b] text-zinc-200">
                  <Icon name="wallet" size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{payment.month}</p>
                  <p className="text-xs text-[var(--st-muted)]">{payment.paid_at ? `Paid ${formatDate(payment.paid_at)}` : 'Not paid yet'}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="ee-mono text-sm">{pkr(payment.amount)}</p>
                  <span className={`mt-1 inline-block rounded-full border border-current/30 px-2.5 py-0.5 text-[12.5px] font-semibold ${payment.status === 'paid' ? STATUS.accepted.tone : STATUS.rejected.tone}`}>
                    {payment.status === 'paid' ? 'Paid' : 'Unpaid'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        </div>
      </section>
    </div>
  );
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

function ReceiptForm({
  supabase,
  demo,
  studentId,
  today,
  defaultAmount,
  receipts,
  onSent,
  onCancel,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  studentId: string;
  today: string;
  defaultAmount: number | null;
  receipts: FeeReceipt[];
  onSent: (receipt: FeeReceipt) => void;
  onCancel: () => void;
}) {
  const thisMonth = monthStart(today);
  const months = [monthStart(addDays(thisMonth, -1)), thisMonth, monthStart(addDays(thisMonth, 32))].filter(
    (month) => !receipts.some((receipt) => receipt.fee_month === month && receipt.status !== 'rejected'),
  );
  const [month, setMonth] = useState(months.includes(thisMonth) ? thisMonth : months[0] ?? thisMonth);
  const [amount, setAmount] = useState(defaultAmount ? String(defaultAmount) : '');
  const [txn, setTxn] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    const rupees = Number(amount);
    if (!Number.isInteger(rupees) || rupees <= 0) return setError('Enter the amount you sent, in rupees.');
    if (txn.trim().length < 4) return setError('Enter the transaction ID from your bank receipt or SMS.');
    if (!file) return setError('Add a screenshot or PDF of the receipt.');
    setSending(true);
    setError('');
    let proofPath: string | null = null;
    if (!demo) {
      const upload = await compressImage(file);
      const path = uploadPath(studentId, `fee-${month.slice(0, 7)}`, upload);
      const { error: uploadError } = await supabase.storage.from('fee-receipts').upload(path, upload, { contentType: upload.type });
      if (uploadError) {
        setSending(false);
        return setError(missing(uploadError.message) ? 'Receipts need a quick update on our side. Please send it on WhatsApp for now.' : 'The file did not upload. Check your connection and try again.');
      }
      proofPath = path;
    }
    const row = { student_id: studentId, fee_month: month, amount_pkr: rupees, transaction_id: txn.trim(), proof_path: proofPath };
    if (demo) {
      setSending(false);
      return onSent({ id: `demo-${Date.now()}`, ...row, status: 'pending', review_note: null, created_at: new Date().toISOString() });
    }
    const { data, error: insertError } = await supabase.from('fee_receipts').insert(row).select('id, fee_month, amount_pkr, transaction_id, status, review_note, created_at').single();
    setSending(false);
    if (insertError) {
      return setError(
        missing(insertError.message)
          ? 'Receipts need a quick update on our side. Please send it on WhatsApp for now.'
          : /already on another receipt/i.test(insertError.message)
            ? 'This transaction ID is already on another receipt. Check it in your bank app.'
            : /duplicate|unique/i.test(insertError.message)
            ? 'You already sent a receipt for that month.'
            : 'Could not send. Please try again.',
      );
    }
    onSent(data as FeeReceipt);
  };

  return (
    <section aria-labelledby="receipt-title" className="st-card st-rise p-5 sm:p-6">
      <CardHead id="receipt-title" title="Upload payment receipt" action={<button type="button" onClick={onCancel} aria-label="Close" className="st-press grid h-10 w-10 place-items-center rounded-full bg-[var(--st-raised)]"><Glyph name="close" size={16} /></button>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div role="group" aria-label="Month" className="flex flex-wrap gap-2">
          {months.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={month === value}
              onClick={() => setMonth(value)}
              className={`st-press min-h-11 rounded-xl border px-3.5 text-sm font-semibold ${month === value ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' : 'border-[var(--st-line-strong)]'}`}
            >
              {monthLabel(value).split(' ')[0]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold text-zinc-300">
            Amount (PKR)
            <input inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 7))} className={`${inputClass} ee-mono mt-2`} />
          </label>
          <label className="text-sm font-semibold text-zinc-300">
            Transaction ID
            <input value={txn} maxLength={64} autoComplete="off" onChange={(event) => setTxn(event.target.value)} className={`${inputClass} ee-mono mt-2`} />
          </label>
        </div>
        <label className="st-press flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--st-line-strong)] px-4 hover:border-yellow-300/40">
          <Glyph name="upload" size={22} className="text-[var(--st-gold)]" />
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{file ? file.name : 'Screenshot or PDF of the receipt'}</span>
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
          {sending ? 'Sending…' : 'Send receipt'}
        </PrimaryButton>
      </div>
    </section>
  );
}

const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th'}`;

/** Progress towards this month's clean-month reward: under 3 strikes and the fee paid by the due day. */
function CleanMonthCard({ today, paid, points, dueDay, discount }: { today: string; paid: boolean; points: number; dueDay: number; discount: number | null }) {
  const month = monthProgress(today);
  const strikesLost = points >= CLEAN_MONTH_MAX_STRIKES;
  const feeLate = !paid && month.day > dueDay;
  const lost = strikesLost || feeLate;
  const reward = discount ? `${pkr(discount)} off next month’s fee` : 'Clean-month reward';
  const text = strikesLost
    ? `${CLEAN_MONTH_MAX_STRIKES} strikes this month, so no reward this time. A fresh start on the 1st.`
    : feeLate
      ? `The fee wasn't paid by the ${ordinal(dueDay)}, so no reward this time. A fresh start next month.`
      : `${reward} if you stay under ${CLEAN_MONTH_MAX_STRIKES} strikes${paid ? '' : ` and pay by the ${ordinal(dueDay)}`}.`;
  const dot = lost ? 'bg-red-400' : points > 0 ? 'bg-[var(--st-gold)]' : 'bg-[var(--st-good)]';

  return (
    <section aria-labelledby="clean-title" className="st-card st-rise-2 p-4 pb-[18px]">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
        <h2 id="clean-title" className="text-[16px] font-semibold">
          Clean month perk
          <span className="font-medium text-[var(--st-muted)]">
            {' '}
            · {formatPoints(points)}/{CLEAN_MONTH_MAX_STRIKES} strikes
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
