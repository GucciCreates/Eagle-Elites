'use client';

import { useState } from 'react';
import { SectorPick, universitiesOf } from '@/components/office/tasks';
import { closing, Empty, Pill, TextBox } from '@/components/office/trips-page';
import { addDays } from '@/lib/date/pakistan';
import { count, gatesOf, groupsOf, status, summaryText, timesFor, tripOf } from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';
import { ordinal } from '@/lib/office/van-setup';
import { longDate } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';

/** Every departure of a day as a card: the votes of each university, and where they live. */
export default function Dispatcher({ date, picked, tools, sector, onSector, go }: { date: string; /** The departure open beside it. */ picked: string | undefined; tools: BoardTools; sector: string; onSector: (sector: string) => void; go: (page: string) => void }) {
  const [summary, setSummary] = useState(false);
  const { board, now } = tools as BoardTools & { board: Board };
  const day = board.days.get(`departure|${date}`)!;
  const plan = board.plans.find((item) => item.id === day.plan);
  const only = universitiesOf(board.sectors, sector);
  // The number stays the same whichever sector is shown. A departure for everyone belongs to every sector.
  const times = timesFor(day).map((time, i) => ({ time, name: `${ordinal(i + 1)} Departure` })).filter(({ time }) => !only || !time.gates?.length || time.gates.some((gate) => only.includes(gate.university)));

  return (
    <>
      <div className="of-top">
        <div className="of-seg" role="group" aria-label="Day">
          {[now.date, addDays(now.date, 1)].map((item) => <button key={item} type="button" aria-pressed={item === date} onClick={() => go(`departures/${item}`)}>{item === now.date ? 'Today' : 'Tomorrow'}</button>)}
        </div>
        {board.sectors.length > 0 && <SectorPick sectors={board.sectors} value={sector} label="Sector" onPick={onSector} />}
        {day.riders.length > 0 && <button type="button" className="of-btn" onClick={() => setSummary(true)}>Van summary</button>}
      </div>
      <p className="of-mute">{plan?.name ?? 'Regular Session'}, {longDate(date)}. {board.off.get(date) ? `${board.off.get(date)}.` : `${count(day.riders.length, 'student')} going home.`}{day.unpicked ? ` ${count(day.unpicked, 'student')} still ${day.unpicked === 1 ? 'has' : 'have'} to pick a time.` : ''}</p>
      {times.length ? (
        <div className="of-cards">
          {times.map(({ time, name }) => {
            const trip = tripOf(day, time, board.vans);
            const [tone, text] = status(day, trip, board.settings, now);
            const riders = only ? trip.riders.filter((rider) => only.includes(rider.university ?? '')) : trip.riders;
            const seen = gatesOf(time, riders);
            // A university without votes is shown too.
            const rows = [...seen, ...(time.gates ?? []).filter((gate) => (!only || only.includes(gate.university)) && !seen.some((row) => row.name === gate.university)).map((gate) => ({ name: gate.university, n: 0, time: gate.time }))].sort((a, b) => a.time.localeCompare(b.time));
            const of = (gender: string) => riders.filter((rider) => rider.gender === gender).length;
            const rest = riders.length - of('male') - of('female');
            const open = () => go(`departures/${date}/${time.id}`);
            return (
              <article key={time.id} className="of-sub" aria-label={name} data-open={time.id === picked || undefined}>
                <div className="of-top"><h3>{name}</h3><Pill tone={tone}>{text}</Pill></div>
                <small>{formatClock(time.time)}{closing(day, time, board, now) && `. ${closing(day, time, board, now)}`}</small>
                <table className="of-table">
                  <thead><tr><th>University</th><th>Time</th><th>Votes</th></tr></thead>
                  <tbody>{rows.length ? rows.map((row) => <tr key={row.name}><td>{row.name}</td><td>{formatClock(row.time)}</td><td>{String(row.n).padStart(2, '0')}</td></tr>) : <tr><td>Every university</td><td>{formatClock(time.time)}</td><td>00</td></tr>}</tbody>
                </table>
                <dl className="of-sum" aria-label="Summary">
                  <div><dt>Total #</dt><dd>{riders.length}</dd></div>
                  <div><dt>M</dt><dd>{of('male')}</dd></div>
                  <div><dt>F</dt><dd>{of('female')}</dd></div>
                  {rest > 0 && <div><dt>Not given</dt><dd>{rest}</dd></div>}
                  {groupsOf(day, { ...trip, riders }).map((group) => <div key={group.name}><dt>{group.name}</dt><dd>{group.riders.length}</dd></div>)}
                </dl>
                <button type="button" className="of-btn" aria-label={`Assign Van, ${name}`} onClick={open}>Assign Van</button>
              </article>
            );
          })}
        </div>
      ) : <Empty title={only ? 'No departures for this sector' : 'No departures yet'}>{only ? 'Choose another sector.' : 'Add them under Admin Settings.'}</Empty>}
      {summary && <TextBox title="Van summary" text={summaryText(day, board.vans)} onClose={() => setSummary(false)} />}
    </>
  );
}
