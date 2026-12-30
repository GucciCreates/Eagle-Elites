'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Box from '@/components/office/box';
import PrivatePhoto from '@/components/office/private-photo';
import { Empty, Pill } from '@/components/office/trips-page';
import { useToaster } from '@/components/ui/toast';
import { whatsappLinkTo } from '@/lib/brand';
import { getPakistanDate } from '@/lib/date/pakistan';
import { feeDate } from '@/lib/fees';
import { formatPkr } from '@/lib/money';
import { cashBy, namesOf, payRows, type Row, type Waiting } from '@/lib/office/payments';
import { count } from '@/lib/office/trips';
import type { PaymentTools } from '@/lib/office/use-payments';
import { normalizePkPhone } from '@/lib/phone';
import { CASH_TAKERS } from '@/lib/student/fee-view';

const PILLS = { paid: ['good', 'Paid'], unpaid: ['bad', 'Not paid'], waiting: ['do', 'To check'], later: ['none', 'Not due yet'] } as const;
/** Ready answers for a payment that is sent back. The student reads them. */
const REASONS = ['The picture isn’t clear', 'The amount is different', 'We didn’t receive it', 'This was already counted'];
const month = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
const rupees = (value: FormDataEntryValue | string | null) => Number(String(value ?? '').replace(/\D/g, '')) || null;

/** Payments to check, who hasn't paid, who holds cash, and every student's fee. */
export default function PaymentsPage({ tools, supabase, open, go }: { tools: PaymentTools; supabase: SupabaseClient; /** The tab in the address. */ open: string | undefined; go: (page: string) => void }) {
  const say = useToaster();
  const [person, setPerson] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [holder, setHolder] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const data = tools.data!;
  const today = getPakistanDate();
  const rows = payRows(data, today, data.graceDays);
  const unpaid = rows.filter((row) => row.view.status === 'unpaid');
  const cash = cashBy(data.cash);
  const tabs = { check: 'To check', unpaid: 'Not paid', cash: 'Cash', all: 'Everyone' };
  const tab = open && open in tabs ? open : 'check';
  const takers = namesOf([...CASH_TAKERS], data.takers, data.waiting.flatMap((item) => item.paid_to ?? []));
  const shown = tab === 'unpaid' ? unpaid : [...rows].sort((a, b) => (a.student.name ?? '').localeCompare(b.student.name ?? '')).filter((row) => `${row.student.name} ${row.student.university} ${row.student.phone}`.toLowerCase().includes(query.trim().toLowerCase()));
  const own = rows.find((row) => row.student.id === person);
  const held = cash.find((item) => item.name === holder);

  const remind = async (list: Row[]) => {
    setBusy(true);
    const { problem: failed, data: sent } = await tools.change('remind_fees', { p_students: list.map((row) => row.student.id) });
    setBusy(false);
    if (failed) say('error', failed);
    else say('ok', Number(sent) ? `${count(Number(sent), 'student')} will get a reminder in the app.` : 'They already got a reminder today.');
  };
  const handIn = async () => {
    setBusy(true);
    const { problem: failed } = await tools.change('hand_in_cash', { p_ids: held!.payments.map((item) => item.id) });
    setBusy(false);
    setProblem(failed);
    if (failed) return;
    setHolder(null);
    say('ok', `${formatPkr(held!.total)} from ${held!.name} is handed in.`);
  };

  const list = (
    <ul className="of-card of-list">
      {shown.slice(0, 300).map((row) => (
        <li key={row.student.id}>
          <button type="button" className="of-row of-pay" onClick={() => setPerson(row.student.id)}>
            <span><b>{row.student.name || 'No name'}</b><small>{when(row, today)}</small></span>
            {tab === 'unpaid' ? <b>{row.owes ? formatPkr(row.owes) : 'No fee set'}</b> : <Status row={row} />}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="of-seg of-tabs" role="group" aria-label="Payments">
        {Object.entries(tabs).map(([name, title]) => <button key={name} type="button" aria-pressed={tab === name} onClick={() => go(`payments/${name}`)}>{title}</button>)}
      </div>

      {tab === 'check' && (data.waiting.length ? (
        <div className="of-checks">{data.waiting.map((item) => <Check key={item.id} item={item} tools={tools} supabase={supabase} takers={takers} today={today} />)}</div>
      ) : <Empty title="All payments are checked">New ones show up here.</Empty>)}

      {tab === 'unpaid' && (unpaid.length ? (
        <>
          <div className="of-top">
            <p>{count(unpaid.length, 'student')}, <b>{formatPkr(unpaid.reduce((sum, row) => sum + row.owes, 0))}</b></p>
            <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => void remind(unpaid)}>Remind them all</button>
          </div>
          {list}
        </>
      ) : <Empty title="Nobody has to pay right now" />)}

      {tab === 'cash' && (cash.length ? (
        <>
          <p>Cash not handed in yet: <b>{formatPkr(cash.reduce((sum, item) => sum + item.total, 0))}</b></p>
          <ul className="of-card of-list">
            {cash.map((item) => (
              <li key={item.name} className="of-row of-pay">
                <span><b>{item.name}</b><small>{formatPkr(item.total)} from {count(item.payments.length, 'payment')}</small></span>
                <button type="button" className="ee-btn ee-btn-secondary" aria-label={`${item.name} handed it in`} onClick={() => { setProblem(null); setHolder(item.name); }}>Handed in</button>
              </li>
            ))}
          </ul>
        </>
      ) : <Empty title="Nobody holds any cash">Cash shows up here once you accept or record it.</Empty>)}

      {tab === 'all' && (
        <>
          <input type="search" className="ee-input" aria-label="Find a student" placeholder="Name, university or phone" value={query} onChange={(event) => setQuery(event.target.value)} />
          {shown.length ? list : <Empty title={query ? 'No student with that name' : 'No students yet'} />}
          {shown.length > 300 && <p className="of-mute">The first 300. Search to find someone else.</p>}
        </>
      )}

      {held && (
        <Box title={`Did ${held.name} hand in ${formatPkr(held.total)}?`} onClose={() => setHolder(null)}>
          <ul className="of-list">{held.payments.map((item) => <li key={item.id} className="of-line"><span>{item.name}{item.paid_on && <small>{feeDate(item.paid_on, today)}</small>}</span><b>{formatPkr(Number(item.amount))}</b></li>)}</ul>
          {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
          <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={() => void handIn()}>{busy ? 'Saving…' : 'Yes, all of it'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setHolder(null)}>Close</button>
        </Box>
      )}
      {own && <Person key={own.student.id} row={own} today={today} takers={takers} tools={tools} supabase={supabase} onRemind={() => void remind([own])} onCheck={() => { setPerson(null); go('payments/check'); }} onClose={() => setPerson(null)} />}
    </>
  );
}

const Status = ({ row }: { row: Row }) => <Pill tone={PILLS[row.view.status][0]}>{PILLS[row.view.status][1]}</Pill>;

/** "Late since 12 December", in one line. */
function when({ view, late }: Row, today: string) {
  const months = view.more ? `${view.more + 1} months. ` : '';
  if (view.status === 'unpaid') return `${months}${view.payBy ? `${late ? 'Had to pay by' : 'Pay by'} ${feeDate(view.payBy, today)}` : 'Pay now'}`;
  if (view.status === 'waiting') return 'The office has to check a payment';
  return view.from ? `Next fee ${feeDate(view.from, today)}` : 'No fee day yet';
}

/** One payment a student sent: the picture or who took the cash, and yes or no. */
function Check({ item, tools, supabase, takers, today }: { item: Waiting; tools: PaymentTools; supabase: SupabaseClient; takers: string[]; today: string }) {
  const say = useToaster();
  const [back, setBack] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cash = item.method === 'cash';
  const name = item.name || 'No name';
  // Not only a warning: the database refuses these too.
  const twice = item.paid ? `${month(item.month)} is already paid. This one can’t be counted too.` : null;

  const send = async (body: Record<string, unknown>, text: string) => {
    setBusy(true);
    setProblem(null);
    const { problem: failed } = await tools.change('check_payment', { p_id: item.id, ...body });
    setBusy(false);
    if (failed) return setProblem(failed);
    say('ok', text);
  };
  const accept = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void send({ p_ok: true, p_amount: rupees(form.get('amount')) ?? 0, p_paid_to: cash ? form.get('to') : null, p_number: cash ? null : form.get('number') || null }, `Accepted. ${name} gets an alert.`);
  };
  const refuse = (note: string) => void send({ p_ok: false, p_note: note }, `Sent back to ${name}.`);

  return (
    <article className="of-card of-check-pay" aria-label={`Payment from ${name}`}>
      <div className="of-top">
        <div><h3>{name}</h3><small>{month(item.month)}, paid {feeDate(item.paid_on ?? item.sent_at.slice(0, 10), today)}</small></div>
        <Pill tone="none">{cash ? 'Cash' : 'Bank'}</Pill>
      </div>
      {!cash && <div className="of-receipt"><PrivatePhoto supabase={supabase} bucket="fee-receipts" path={item.picture} label={`Receipt from ${name}`} big /></div>}
      {item.same && <p className="of-note" data-tone="bad">The same picture was already sent: {item.same}. Check that it isn’t the same payment.</p>}
      {twice && <p className="of-note" data-tone="bad">{twice}</p>}
      {item.fee !== null && item.fee !== item.amount && <p className="of-note" data-tone="do">Their fee is {formatPkr(item.fee)}.</p>}
      <form onSubmit={accept} noValidate>
        <div className="of-pair">
          <label>Amount, PKR<input name="amount" className="ee-input" inputMode="numeric" maxLength={9} defaultValue={item.amount} /></label>
          {cash
            ? <label>Given to<input name="to" className="ee-input" maxLength={80} list={`to-${item.id}`} defaultValue={item.paid_to ?? ''} /><datalist id={`to-${item.id}`}>{takers.map((taker) => <option key={taker} value={taker} />)}</datalist></label>
            : <label>Bank number<input name="number" className="ee-input" maxLength={64} autoComplete="off" placeholder="If you see one" defaultValue={item.number ?? ''} /></label>}
        </div>
        {problem && !back && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
        <div className="of-two">
          <button className="ee-btn ee-btn-sun" disabled={busy || Boolean(twice)}>{busy ? 'Saving…' : 'Accept'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => { setProblem(null); setBack(true); }}>Send back</button>
        </div>
      </form>
      {back && (
        <Box title="What’s wrong with it?" onClose={() => setBack(false)}>
          <p className="of-mute">{name} reads this and can send it again.</p>
          {REASONS.map((reason) => <button key={reason} type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => refuse(reason)}>{reason}</button>)}
          <form onSubmit={(event) => { event.preventDefault(); refuse(String(new FormData(event.currentTarget).get('note') ?? '')); }} noValidate>
            <label>Something else<input name="note" className="ee-input" maxLength={300} /></label>
            {problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>}
            <button className="ee-btn ee-btn-sun" disabled={busy}>Send back</button>
          </form>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setBack(false)}>Close</button>
        </Box>
      )}
    </article>
  );
}

type Paid = { id: string; fee_month: string; amount: number; paid_on: string | null; method?: string | null; paid_to?: string | null };
const OTHER = 'other';

/** One student: where their fee stands, record a payment, their own fee, and what they paid. */
function Person({ row, today, takers, tools, supabase, onRemind, onCheck, onClose }: { row: Row; today: string; takers: string[]; tools: PaymentTools; supabase: SupabaseClient; onRemind: () => void; onCheck: () => void; onClose: () => void }) {
  const say = useToaster();
  const { student, view } = row;
  const name = student.name || 'No name';
  const [doing, setDoing] = useState<'pay' | 'fee' | null>(null);
  const [removing, setRemoving] = useState<Paid | null>(null);
  const [who, setWho] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState<Paid[] | null>(null);

  useEffect(() => {
    let gone = false;
    void supabase.from('fee_payments').select('*').eq('student_id', student.id).order('fee_month', { ascending: false }).then(({ data }) => {
      if (!gone && data) setPaid(data as Paid[]);
    });
    return () => {
      gone = true;
    };
  }, [student.id, supabase]);

  const step = (next: 'pay' | 'fee' | null) => {
    setProblem(null);
    setRemoving(null);
    setDoing(next);
  };
  const save = async (what: string, body: Record<string, unknown>, text: string) => {
    setBusy(true);
    setProblem(null);
    const { problem: failed } = await tools.change(what, body);
    setBusy(false);
    if (failed) return setProblem(failed);
    say('ok', text);
    onClose();
  };
  const record = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!who) return setProblem('Choose where the money went.');
    const to = who === 'bank' ? null : who === OTHER ? String(form.get('name') ?? '').trim() : who;
    if (to === '') return setProblem('Write who took the cash.');
    void save('record_payment', { p_student: student.id, p_month: view.month, p_amount: rupees(form.get('amount')), p_paid_to: to, p_paid_on: form.get('on') || null, p_number: who === 'bank' ? form.get('number') || null : null }, `${name} is marked as paid for ${month(view.month)}.`);
  };
  const saveFee = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fee = rupees(new FormData(event.currentTarget).get('fee'));
    void save('set_student_fee', { p_student: student.id, p_fee: fee }, fee ? `${name} pays ${formatPkr(fee)} a month.` : `${name} pays the usual fee.`);
  };

  const phone = normalizePkPhone(student.phone);
  const hello = `Hi ${name.split(/\s+/)[0]}, this is Eagles Elite. Your monthly fee${row.owes ? ` of ${formatPkr(row.owes)}` : ''} is due. Please pay it and send the receipt in the app. Already paid? Please tell us here.`;
  const alert = problem && <p role="alert" className="of-note" data-tone="bad">{problem}</p>;

  if (doing === 'pay') {
    return (
      <Box title={`${name} paid for ${month(view.month)}`} onClose={onClose}>
        <form onSubmit={record} noValidate>
          <label>Amount, PKR<input name="amount" className="ee-input" inputMode="numeric" maxLength={9} defaultValue={student.fee ?? ''} /></label>
          <label>Where did the money go?
            <select value={who} onChange={(event) => { setProblem(null); setWho(event.target.value); }}>
              <option value="" disabled>Choose</option>
              <option value="bank">Bank account</option>
              {takers.map((taker) => <option key={taker} value={taker}>Cash to {taker}</option>)}
              <option value={OTHER}>Cash to someone else</option>
            </select>
          </label>
          {who === OTHER && <label>Who took the cash?<input name="name" className="ee-input" maxLength={80} /></label>}
          {who === 'bank' && <label>Bank number, if you have it<input name="number" className="ee-input" maxLength={64} autoComplete="off" /></label>}
          <label>Paid on<input name="on" type="date" className="ee-input" max={today} defaultValue={today} /></label>
          <p className="of-mute">This counts as the whole month.</p>
          {alert}
          <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => step(null)}>Back</button>
        </form>
      </Box>
    );
  }
  if (doing === 'fee') {
    return (
      <Box title={`${name}’s monthly fee`} onClose={onClose}>
        <form onSubmit={saveFee} noValidate>
          <label>PKR a month<input name="fee" className="ee-input" inputMode="numeric" maxLength={9} defaultValue={student.fee ?? ''} /></label>
          <p className="of-mute">For example, less for brothers and sisters. Leave it empty for the usual fee.</p>
          {alert}
          <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => step(null)}>Back</button>
        </form>
      </Box>
    );
  }
  if (removing) {
    return (
      <Box title={`Remove ${formatPkr(Number(removing.amount))} for ${month(removing.fee_month)}?`} onClose={onClose}>
        <p>Only for a mistake. {month(removing.fee_month)} is unpaid again, and {name} gets an alert.</p>
        {alert}
        <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={() => void save('remove_payment', { p_id: removing.id }, 'The payment is removed.')}>{busy ? 'Saving…' : 'Remove it'}</button>
        <button type="button" className="ee-btn ee-btn-secondary" onClick={() => step(null)}>Keep it</button>
      </Box>
    );
  }
  return (
    <Box title={name} onClose={onClose}>
      <dl className="of-facts">
        <div><dt>Fee</dt><dd><Status row={row} /></dd></div>
        <div><dt>{when(row, today)}</dt><dd>{row.owes > 0 && formatPkr(row.owes)}</dd></div>
        <div><dt>{student.own_fee ? 'Own monthly fee' : 'Monthly fee'}</dt><dd>{student.fee ? formatPkr(student.fee) : 'Not set'} <button type="button" className="of-link" onClick={() => step('fee')}>Change</button></dd></div>
        {student.phone && <div><dt>Phone</dt><dd><a className="of-link" href={`tel:${student.phone}`}>{student.phone}</a></dd></div>}
      </dl>
      {view.status === 'waiting'
        ? <button type="button" className="ee-btn ee-btn-sun" onClick={onCheck}>Check the payment they sent</button>
        : <button type="button" className="ee-btn ee-btn-sun" onClick={() => step('pay')}>Record a payment</button>}
      {view.status === 'unpaid' && (
        <div className="of-two">
          <button type="button" className="ee-btn ee-btn-secondary" onClick={onRemind}>App reminder</button>
          {phone && <a className="ee-btn ee-btn-secondary" href={whatsappLinkTo(phone, hello)} target="_blank" rel="noreferrer">WhatsApp</a>}
        </div>
      )}
      <h3>Paid</h3>
      {paid === null ? <p className="of-mute">Loading…</p> : paid.length ? (
        <ul className="of-list">
          {paid.map((item) => (
            <li key={item.id} className="of-line">
              <span>{month(item.fee_month)} {item.fee_month.slice(0, 4)}, {formatPkr(Number(item.amount))}<small>{[item.method === 'cash' ? `Cash to ${item.paid_to}` : item.method === 'bank' ? 'Bank' : null, item.paid_on && feeDate(item.paid_on, today)].filter(Boolean).join(', ')}</small></span>
              <button type="button" className="of-link" aria-label={`Remove the payment for ${month(item.fee_month)}`} onClick={() => { setProblem(null); setRemoving(item); }}>Remove</button>
            </li>
          ))}
        </ul>
      ) : <p className="of-mute">Nothing yet.</p>}
      <button type="button" className="ee-btn ee-btn-secondary" onClick={onClose}>Close</button>
    </Box>
  );
}
