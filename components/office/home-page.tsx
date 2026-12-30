import { payRows, type Payments } from '@/lib/office/payments';
import { count } from '@/lib/office/trips';
import type { Board } from '@/lib/office/use-board';
import { longDate, type Now } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';

/** On top of the first screen: what is waiting, and what still has to be set up. */
export default function HomePage({ board, money, now, waiting, unfinished, go }: { board: Board | null; /** Undefined for staff who don't see money; null while it loads. */ money: (Payments & { graceDays: number }) | null | undefined; now: Now; waiting: number; unfinished: number; go: (page: string) => void }) {
  // Until the owner has filled these in, the first screen says what is missing, in the order to do it.
  const setup = board && [
    { page: 'settings/universities', title: 'Universities and sectors', done: board.sectors.length > 0, text: board.sectors.length ? count(board.sectors.length, 'sector') : 'Not yet' },
    { page: 'settings/departures', title: 'Departure times', done: board.times.some((time) => time.kind === 'departure' && time.active), text: count(board.times.filter((time) => time.kind === 'departure' && time.active && !time.plan).length, 'departure') },
    { page: 'settings/arrivals', title: 'Arrival times and stops', done: board.times.some((time) => time.kind === 'arrival' && time.active && time.stops.length > 0), text: count(board.times.filter((time) => time.kind === 'arrival' && time.active).length, 'arrival') },
    { page: 'settings/vans', title: 'Vans and drivers', done: board.vans.length > 0, text: count(board.vans.length, 'van') },
  ];
  const unpaid = money ? payRows(money, now.date, money.graceDays).filter((row) => row.view.status === 'unpaid').length : 0;
  return (
    <>
      <p className="of-mute">{longDate(now.date)}, {formatClock(now.time)}</p>
      {setup && !setup.slice(1).every((step) => step.done) && (
        <section className="of-card" aria-label="First, set up your list">
          <h3>First, set up your list</h3>
          <p className="of-mute">Do them in this order. You can change everything later.</p>
          <ol className="of-list">
            {setup.map((step, i) => (
              <li key={step.page}><button type="button" className="of-row of-step" onClick={() => go(step.page)}><b>{i + 1}</b><span><b>{step.title}</b><small>{step.done ? step.text : 'Not yet'}</small></span><b className="of-link">{step.done ? 'Change' : 'Set up'}</b></button></li>
            ))}
          </ol>
        </section>
      )}
      <div className="of-small">
        {money !== undefined && <button type="button" className="of-tile" onClick={() => go('payments')}><b>Payments</b><span data-todo={Boolean(money?.waiting.length) || undefined}>{!money ? 'Receipts and fees' : money.waiting.length ? `${money.waiting.length} to check` : unpaid ? `${unpaid} not paid` : 'All checked'}</span></button>}
        <button type="button" className="of-tile" onClick={() => go('students')}><b>New students</b><span data-todo={waiting > 0 || undefined}>{waiting ? `${waiting} to check` : unfinished ? `${unfinished} didn’t finish` : 'Nobody waiting'}</span></button>
      </div>
    </>
  );
}
