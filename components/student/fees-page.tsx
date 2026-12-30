'use client';

import { useEffect, useRef, useState } from 'react';
import { Sheet } from '@/components/onboarding/photo-ui';
import { Chips } from '@/components/student/picks';
import Icon from '@/components/ui/icons';
import type { useToast } from '@/components/ui/toast';
import { addDays } from '@/lib/date/pakistan';
import { feeDate } from '@/lib/fees';
import { formatPkr } from '@/lib/money';
import { shortDate } from '@/lib/rides';
import type { PaymentSettings } from '@/lib/settings/payment';
import { CASH_TAKERS, feeHistory, type FeeView } from '@/lib/student/fee-view';
import type { FeeData, Payment } from '@/lib/student/use-fees';
import { validateUpload } from '@/lib/upload/compress';

const DRIVER = 'Driver';

const PILLS: Record<FeeView['status'], [tone: string, text: string]> = {
  paid: ['good', 'Paid'],
  unpaid: ['bad', 'Not paid'],
  waiting: ['wait', 'Waiting for the office'],
  later: ['wait', 'Not due yet'],
};
const ENTRY_PILLS = { paid: ['good', 'Paid'], waiting: ['wait', 'Waiting'], refused: ['bad', 'Not accepted'] } as const;

export function FeePill({ status }: { status: FeeView['status'] }) {
  const [tone, text] = PILLS[status];
  return <span className="sd-pill" data-tone={tone}>{text}</span>;
}

const period = (view: FeeView) => (view.from && view.to ? `${shortDate(view.from)} to ${shortDate(view.to)}` : 'This month');

/** The monthly fee: what's due, two ways to say it's paid, and what was paid before. */
export default function FeesPage({ data, view, today, send, say }: { data: FeeData; view: FeeView; today: string; send: (payment: Payment) => Promise<string | null>; say: ReturnType<typeof useToast>['say'] }) {
  const [open, setOpen] = useState<'receipt' | 'cash' | null>(null);
  const [busy, setBusy] = useState(false);
  const { monthly } = data;
  const history = feeHistory(data.receipts, data.payments);

  const submit = async (how: { method: 'online'; file: File } | { method: 'cash'; paidTo: string }) => {
    setBusy(true);
    const problem = await send({ ...how, month: view.month, amount: monthly!, paidOn: today });
    setBusy(false);
    if (problem) return say('error', problem);
    setOpen(null);
    say('ok', 'Sent to the office');
  };

  const rows: [string, string | null][] = [
    ...(view.status === 'paid'
      ? ([['Paid until', view.from && feeDate(addDays(view.from, -1), today)], ['Next fee', view.from && feeDate(view.from, today)]] as [string, string | null][])
      : ([['For', period(view)], ['Pay by', view.payBy && feeDate(view.payBy, today)]] as [string, string | null][])),
    ['Date of joining', data.joined && `${feeDate(data.joined)} ${data.joined.slice(0, 4)}`],
  ];

  return (
    <main className="sd-body">
      <h1 className="sr-only">Fees</h1>
      <section className="sd-card" aria-label="Your fee">
        <div className="sd-spread sd-amount">
          <h2>{monthly ? formatPkr(monthly) : 'Your fee'}</h2>
          <FeePill status={view.status} />
        </div>
        <dl className="sd-rows sd-until mt-2">
          {rows.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>

      {view.more > 0 && <p className="sd-warn">{view.more === 1 ? '1 more month is' : `${view.more} more months are`} not paid. Send this one first, then the next.</p>}
      {view.refused && <p className="sd-warn"><b>The office didn’t accept your last payment.</b> {view.refused.review_note || 'Please send it again.'}</p>}
      {view.status === 'waiting' && <p className="sd-info">The office will check it. You don’t need to do anything else.</p>}
      {view.canSend && !monthly && <p className="sd-info">The office hasn’t set your fee yet.</p>}
      {view.canSend && monthly && (
        <div className="sd-two">
          <button type="button" className="ee-btn ee-btn-sun" onClick={() => setOpen('receipt')}>Upload receipt</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setOpen('cash')}>Gave cash</button>
        </div>
      )}

      <section className="sd-card" aria-labelledby="fee-history">
        <h3 id="fee-history">Payment history</h3>
        {history.length === 0 && <p className="sd-sub mt-1">Nothing yet.</p>}
        <ul className="sd-history">
          {history.map((entry) => (
            <li key={entry.key}>
              <div><b>{formatPkr(entry.amount)}</b><small>{feeDate(entry.date, today)} · {entry.how}</small></div>
              <span className="sd-pill" data-tone={ENTRY_PILLS[entry.status][0]}>{ENTRY_PILLS[entry.status][1]}</span>
            </li>
          ))}
        </ul>
      </section>

      {open === 'receipt' && <ReceiptSheet bank={data.bank} title={`${formatPkr(monthly)} for ${period(view)}`} busy={busy} onSend={(file) => void submit({ method: 'online', file })} onClose={() => setOpen(null)} />}
      {open === 'cash' && <CashSheet title={`${formatPkr(monthly)} for ${period(view)}`} busy={busy} onSend={(paidTo) => void submit({ method: 'cash', paidTo })} onClose={() => setOpen(null)} />}
    </main>
  );
}

function ReceiptSheet({ bank, title, busy, onSend, onClose }: { bank: PaymentSettings; title: string; busy: boolean; onSend: (file: File) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<{ file: File; preview: string | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  const pick = (next: File | undefined) => {
    if (!next) return;
    const wrong = validateUpload(next);
    setProblem(wrong);
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
    if (wrong) {
      setPicked(null);
      return;
    }
    const preview = next.type.startsWith('image/') && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(next)
      : null;
    previewRef.current = preview;
    setPicked({ file: next, preview });
  };
  const file = picked?.file ?? null;
  return (
    <Sheet title="Upload receipt" subtitle={`${title}. Send it to this account, then add the receipt.`} onClose={onClose}>
      <div className="sd-sheet">
        <dl className="sd-bank">
          {([['Bank', bank.bank_name], ['Account title', bank.account_title], ['Account number', bank.account_number, 'account number'], ['IBAN', bank.iban, 'IBAN']]).map(([name, value, copy]) => value && (
            <div key={name}><dt>{name}</dt><dd>{value}</dd>{copy && <dd><Copy value={value} name={copy} /></dd>}</div>
          ))}
        </dl>
        <label className="sd-file">
          {picked?.preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview before upload
            <img src={picked.preview} alt="Receipt preview" className="sd-thumb mx-auto" />
          ) : (
            <Icon name={file ? 'check-circle' : 'camera'} size={22} className={file ? 'text-[var(--p-good)]' : 'text-[var(--p-mute)]'} />
          )}
          <span>{file ? <>{file.name}<br /><span className="sd-sub">Tap to change</span></> : 'Add a photo of the receipt'}</span>
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(event) => pick(event.target.files?.[0])} />
        </label>
        {problem && <p role="alert" className="sd-off text-[15px]">{problem}</p>}
        <div className="sd-foot"><button type="button" className="ee-btn ee-btn-sun sd-save" disabled={!file || busy} onClick={() => file && onSend(file)}>{busy ? 'Sending…' : 'Send receipt'}</button></div>
      </div>
    </Sheet>
  );
}

/** Copies a number and says so for a moment. */
function Copy({ value, name }: { value: string; name: string }) {
  const [state, setState] = useState<'copied' | 'refused' | null>(null);
  useEffect(() => {
    if (!state) return;
    const timer = window.setTimeout(() => setState(null), 2_500);
    return () => window.clearTimeout(timer);
  }, [state]);
  // Without the clipboard (an old browser) there is nothing to call.
  const copy = async () => navigator.clipboard.writeText(value.replace(/\s+/g, ''));
  return (
    <button type="button" className="sd-copy" data-copied={state === 'copied' || undefined} aria-label={state ? undefined : `Copy ${name}`} onClick={() => void copy().then(() => setState('copied'), () => setState('refused'))}>
      <Icon name={state === 'copied' ? 'check' : 'copy'} size={15} /> <span aria-live="polite" className="sd-copy-word">{state === 'copied' ? 'Copied' : state ? 'Hold to copy' : 'Copy'}</span>
    </button>
  );
}

function CashSheet({ title, busy, onSend, onClose }: { title: string; busy: boolean; onSend: (paidTo: string) => void; onClose: () => void }) {
  const [who, setWho] = useState<string>();
  const [driver, setDriver] = useState('');
  const name = driver.trim();
  const paidTo = who === DRIVER ? name && `${name} (driver)` : who;
  return (
    <Sheet title="Gave cash" subtitle={title} onClose={onClose}>
      <div className="sd-sheet">
        <div>
          <h3>Who did you give it to?</h3>
          <Chips label="Who did you give it to?" options={[...CASH_TAKERS, DRIVER].map((value) => ({ value, text: value }))} value={who} onPick={setWho} />
        </div>
        {who === DRIVER && (
          <label className="grid gap-1.5 text-[15px] font-semibold">
            Driver’s name
            <input type="text" className="sd-field" value={driver} maxLength={60} autoComplete="off" onChange={(event) => setDriver(event.target.value)} />
          </label>
        )}
        <div className="sd-foot"><button type="button" className="ee-btn ee-btn-sun sd-save" disabled={!paidTo || busy} onClick={() => paidTo && onSend(paidTo)}>{busy ? 'Sending…' : 'Send to the office'}</button></div>
      </div>
    </Sheet>
  );
}
