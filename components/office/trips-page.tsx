'use client';

import { useState, type ReactNode } from 'react';
import Box from '@/components/office/box';
import { useToaster } from '@/components/ui/toast';
import { addDays } from '@/lib/date/pakistan';
import {
  areasIn, busyWith, count, gatesOf, genders, groupsOf, hasClosed, hasLeft, inVan, later, leavesFor, missedBy, movesTo, onRoad, ROADS, sharedVan, status, stopsOf, summaryText, timesFor, tripOf, tripText, type OfficeDay, type Rider, type Tone, type Trip, type Van,
} from '@/lib/office/trips';
import type { Board, BoardTools } from '@/lib/office/use-board';
import { closesAt, dayWord, longDate, type Kind, type Now, type RideTime } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';
import type { SupabaseClient } from '@supabase/supabase-js';

export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className="of-pill" data-tone={tone}>{children}</span>;

/** Arrivals: every time of the day, how many students, and what is still to do. */
export function DayPage({ kind, date, tools, go }: { kind: Kind; date: string; tools: BoardTools; go: (page: string) => void }) {
  const [summary, setSummary] = useState(false);
  const { board, now } = tools as BoardTools & { board: Board };
  const day = board.days.get(`${kind}|${date}`)!;
  const page = `${kind}s`;
  const times = timesFor(day);
  return (
    <>
      <div className="of-top">
        <div className="of-seg" role="group" aria-label="Day">
          {[now.date, addDays(now.date, 1)].map((item) => (
            <button key={item} type="button" aria-pressed={item === date} onClick={() => go(`${page}/${item}`)}>{item === now.date ? 'Today' : 'Tomorrow'}</button>
          ))}
        </div>
        {day.riders.length > 0 && <button type="button" className="of-btn" onClick={() => setSummary(true)}>Van summary</button>}
      </div>
      <p className="of-mute">{longDate(date)}. {board.off.get(date) ? `${board.off.get(date)}.` : `${count(day.riders.length, 'student')} coming${day.riders.length ? `: ${genders(day.riders)}` : ''}.`}</p>
      {times.length ? (
        <ul className="of-card of-list">
          {times.map((time) => {
            const trip = tripOf(day, time, board.vans);
            const [tone, text] = status(day, trip, board.settings, now);
            return (
              <li key={time.id}>
                <button type="button" className="of-row of-time" onClick={() => go(`${page}/${date}/${time.id}`)}>
                  <time>{formatClock(time.time)}</time>
                  <span><b>{count(trip.riders.length, 'student')}</b>{trip.riders.length > 0 && <small>{genders(trip.riders)}</small>}<small>{closing(day, time, board, now)}</small></span>
                  <Pill tone={tone}>{text}</Pill>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <Empty title="No arrivals yet">The arrival times are not set yet.</Empty>}
      <button type="button" className="ee-btn ee-btn-secondary" onClick={() => go(`settings/${page}`)}>Change the times and stops</button>
      {summary && <TextBox title="Van summary" text={summaryText(day, board.vans)} onClose={() => setSummary(false)} />}
    </>
  );
}

/** "F8 12:00 PM, NDU 12:10 PM"; nothing when it is for everyone. */
export const gateLine = (time: RideTime) => (time.gates ?? []).map((gate) => `${gate.university} ${formatClock(gate.time)}`).join(', ');

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="of-card of-empty"><b>{title}</b>{children}</div>;

/** "Closes today at 5:00 PM", or that it has. */
export function closing(day: OfficeDay, time: RideTime, board: Board, now: Now) {
  if (day.cancelled.has(time.id) || hasLeft(day, time, now)) return '';
  if (hasClosed(day, time, board.settings, now)) return 'Closed for changes';
  const at = closesAt(board.settings, day.kind, day.date, time);
  return `Closes ${at.date === now.date ? '' : `${dayWord(at.date, now.date)} `}at ${formatClock(at.time)}`;
}

/** Text to paste in WhatsApp. */
export function TextBox({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
  const [copied, setCopied] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('Copied. Paste it in WhatsApp.');
    } catch {
      setCopied('Your browser didn’t allow copying. Select the text instead.');
    }
  };
  return (
    <Box title={title} onClose={onClose}>
      <pre tabIndex={0}>{text}</pre>
      <button type="button" className="ee-btn ee-btn-sun" onClick={() => void copy()}>Copy</button>
      <p role="status" className="of-mute">{copied}</p>
      <button type="button" className="ee-btn ee-btn-secondary" onClick={onClose}>Close</button>
    </Box>
  );
}

type Asking = { what: 'late' | 'swap' | 'note'; van: Van } | { what: 'cancel'; to: RideTime } | { what: 'text' | 'preview' } | null;

/** One departure or arrival: who goes, and in which van. */
export function TripPage({ day, time, tools, supabase, go }: { day: OfficeDay; time: RideTime; tools: BoardTools; supabase: SupabaseClient; go: (page: string) => void }) {
  const say = useToaster();
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const { board, now, saving, change, chooseVan } = tools as BoardTools & { board: Board };
  const { vans, settings } = board;
  const trip = tripOf(day, time, vans);
  const { riders, left, extra } = trip;
  const [tone, text] = status(day, trip, settings, now);
  const gone = hasLeft(day, time, now);
  const cancelledTo = day.times.find((item) => item.id === day.cancelled.get(time.id));
  const targets = day.kind === 'departure' ? movesTo(day, trip, now) : [];
  const vanOf = (id: string) => vans.find((van) => van.id === id)!;

  const choose = async (who: Rider[], van: string | null) => {
    const { problem } = await chooseVan(day, time.id, who.map((rider) => rider.id), van);
    if (problem) say('error', problem);
    return problem;
  };
  /** One of the database's functions for this trip. */
  const run = async (name: string, more: Record<string, unknown>, done: (told: number, data: unknown) => string) => {
    setBusy(true);
    const { problem, data } = await change(() => supabase.rpc(name, { p_date: day.date, p_time: time.id, ...more }));
    setBusy(false);
    setAsking(null);
    say(problem ? 'error' : 'ok', problem ?? done(Number(data) || 0, data));
    return !problem;
  };
  /** The last time this ride was sent, for students without a van. */
  const lastTime = () => run('same_vans', {}, (_, data) => {
    const { date, filled, off } = data as { date: string | null; filled: number; off: string[] };
    if (!date) return 'This is the first time, so there are no earlier vans to use.';
    return `${filled ? `Vans of ${longDate(date)} filled in for ${count(filled, 'student')}. Check them, then send.` : `No van of ${longDate(date)} fits.`}${off.length ? ` ${off.join(', ')} can’t go now.` : ''}`;
  });
  const pick = (who: Rider[], label: string) => <VanPick day={day} time={time} trip={trip} vans={vans} who={who} label={label} locked={gone} onPick={(van) => void choose(who, van)} />;
  const person = (rider: Rider) => (
    <li key={rider.id} className="of-kid">
      <div><b>{rider.name}</b><small>{rider.university ?? 'No university'}{rider.phone && <>, <a href={`tel:${rider.phone}`}>{rider.phone}</a></>}</small></div>
      {pick([rider], `Van for ${rider.name}`)}
    </li>
  );

  return (
    <>
      <div className="of-top">
        <div><h2>{formatClock(time.time)} {day.kind}</h2><p className="of-mute">{dayWord(day.date, now.date) === 'today' ? 'Today' : 'Tomorrow'}, {longDate(day.date)}</p></div>
        <Pill tone={tone}>{text}</Pill>
      </div>
      {cancelledTo ? (
        <Empty title="This departure is cancelled">Its students go at {formatClock(cancelledTo.time)} instead, and got an alert.</Empty>
      ) : !riders.length ? (
        <Empty title="Nobody has picked this time" />
      ) : (
        <>
          {extra > 0 && !gone && <p className="of-note" data-tone="bad">{extra} more than the seats. Move some students to another van.</p>}
          <div className="of-split">
            <section className="of-card" aria-label="Students">
              <div className="of-top"><div><h3>{count(riders.length, 'student')}</h3><small>{genders(riders)}</small></div><span className="of-mute">{closing(day, time, board, now)}</span></div>
              {day.kind === 'departure' && (
                <ul className="of-stops" aria-label="By university">
                  {gatesOf(time, riders).map((gate) => <li key={gate.name}><span>{(time.gates?.length ?? 0) > 0 && <time>{formatClock(gate.time)}</time>} {gate.name}</span><b>{gate.n}</b></li>)}
                </ul>
              )}
              {!gone && left.length > 0 && <button type="button" className="ee-btn ee-btn-secondary" disabled={busy || saving} onClick={() => void lastTime()}>Same vans as last time</button>}
              {groupsOf(day, trip).map((group) => (
                <div key={group.name} className="of-group">
                  <div className="of-pair"><div><b>{group.name}</b><small>{count(group.riders.length, 'student')}</small></div>{pick(group.riders, `Van for ${group.name}`)}</div>
                  <details>
                    <summary>{day.kind === 'arrival' ? 'Stops and names' : 'Names'}</summary>
                    {day.kind === 'arrival' ? group.stops.map((stop) => (
                      <div key={stop.name} className="of-stop">
                        <div className="of-pair"><div><b>{stop.name}</b><small>{stop.time ? formatClock(stop.time) : 'No time'}, {count(stop.riders.length, 'student')}</small></div>{pick(stop.riders, `Van for ${stop.name}`)}</div>
                        <ul>{stop.riders.map(person)}</ul>
                      </div>
                    )) : <ul>{group.riders.map(person)}</ul>}
                  </details>
                </div>
              ))}
            </section>

            <section className="of-side" aria-label="Vans">
              {!trip.vans.length && <Empty title="No vans yet">Choose a van beside each area.</Empty>}
              {trip.vans.map((id) => {
                const van = vanOf(id);
                const inside = inVan(riders, id);
                const { late = 0, road = null, note = null, sentNote = null } = onRoad(day, time.id, id) ?? {};
                return (
                  <article key={id} className="of-card" aria-label={`Van ${van.number}`}>
                    <div className="of-top"><span className="of-plate">{van.number}</span><b>{inside.length} of {van.seats} seats</b></div>
                    <div className="of-bar" data-over={inside.length > van.seats || undefined}><i style={{ width: `${Math.min(100, (inside.length / van.seats) * 100)}%` }} /></div>
                    <p>{van.type}, {van.driver ?? 'no driver yet'}{van.phone && <>, <a href={`tel:${van.phone}`}>{van.phone}</a></>}</p>
                    <p className="of-mute">{genders(inside)}</p>
                    {!van.running && <p className="of-note" data-tone="bad">This van is not running. Change it.</p>}
                    {late > 0 && <p><Pill tone="bad">{late} minutes late</Pill></p>}
                    {note && <p className="of-note" data-tone="wait">Note: {note}{note !== sentNote && ' (not sent yet)'}</p>}
                    {day.kind === 'departure' && (time.gates?.length ?? 0) > 0 && (
                      <ul className="of-stops of-gates" aria-label="Pickup order">
                        {gatesOf(time, inside).map((gate) => <li key={gate.name}><span><time>{formatClock(later(gate.time, late))}</time> {gate.name}</span><b>{gate.n}</b></li>)}
                      </ul>
                    )}
                    <ul className="of-stops">
                      {day.kind === 'arrival'
                        ? stopsOf(time, inside).map((stop) => <li key={stop.name}><span>{stop.time && <time>{formatClock(later(stop.time, late))}</time>} {stop.name}</span><b>{stop.riders.length}</b></li>)
                        : areasIn(inside).map(([area, n]) => <li key={area}><span>{area}</span><b>{n}</b></li>)}
                    </ul>
                    {!gone && (
                      <>
                        {day.kind === 'departure' && (
                          <label className="of-road"><span>Road</span>
                            <select value={road ?? ''} disabled={busy} onChange={(event) => void run('set_van_road', { p_van: id, p_road: event.target.value }, () => 'Road saved')}>
                              <option value="">Not chosen</option>
                              {[...new Set([...ROADS, ...(road ? [road] : [])])].map((item) => <option key={item}>{item}</option>)}
                            </select>
                          </label>
                        )}
                        <div className="of-two">
                          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'late', van })}>Running late</button>
                          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'swap', van })}>Change van</button>
                        </div>
                        <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'note', van })}>{note ? 'Change the note' : 'Add a note'}</button>
                      </>
                    )}
                  </article>
                );
              })}
              <div className="of-card">
                {!gone && (trip.sent ? (
                  <p className="of-note" data-tone="good">Sent. Each student sees only their own van.</p>
                ) : (
                  <>
                    {trip.changed && <p className="of-note" data-tone="do">Something changed after you sent the vans. Students see the old van until you send again.</p>}
                    <button type="button" className="ee-btn ee-btn-sun" disabled={left.length > 0 || busy || saving} onClick={() => void run('send_vans', {}, (told) => `${count(told, 'student')} got an alert with their van`)}>
                      {busy ? 'Sending…' : extra ? `Send anyway, ${extra} extra` : trip.changed ? 'Send again' : 'Send vans to students'}
                    </button>
                    <p className="of-mute">{left.length ? `${count(left.length, 'student')} still ${left.length === 1 ? 'needs' : 'need'} a van.` : 'Each student sees only their own van.'}</p>
                  </>
                ))}
                <div className="of-two">
                  <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'text' })}>WhatsApp list</button>
                  <button type="button" className="ee-btn ee-btn-secondary" disabled={!trip.vans.length} onClick={() => setAsking({ what: 'preview' })}>What students see</button>
                </div>
                {targets.length > 0 && !gone && <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking({ what: 'cancel', to: targets[0] })}>Cancel this departure</button>}
              </div>
            </section>
          </div>
        </>
      )}

      {asking?.what === 'text' && <TextBox title="List for WhatsApp" text={tripText(day, trip, vans)} onClose={() => setAsking(null)} />}
      {asking?.what === 'preview' && <Preview day={day} trip={trip} vans={vans} now={now} onClose={() => setAsking(null)} />}
      {asking?.what === 'late' && (
        <Box title={`Van ${asking.van.number} is running late`} onClose={() => setAsking(null)}>
          <p className="of-mute">Only the students who were sent this van get an alert.</p>
          {[10, 15, 20, 30, 0].filter((by) => by || onRoad(day, time.id, asking.van.id)?.late).map((by) => (
            <button key={by} type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={() => void run('set_van_late', { p_van: asking.van.id, p_minutes: by }, (told) => (told ? `${count(told, 'student')} got an alert` : 'Saved. No student was sent this van yet.'))}>{by ? `${by} minutes` : 'Back on time'}</button>
          ))}
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Close</button>
        </Box>
      )}
      {asking?.what === 'note' && (
        <Box title={`Note for van ${asking.van.number}`} onClose={() => setAsking(null)}>
          <form onSubmit={(event) => {
            event.preventDefault();
            const text = String(new FormData(event.currentTarget).get('note') ?? '').trim();
            void run('set_van_note', { p_van: asking.van.id, p_note: text }, () => (riders.some((rider) => rider.sent) ? 'Saved. Press Send again so students see it.' : 'Saved. Students see it when you send the vans.'));
          }}>
            <label>Every student in this van sees it<input name="note" className="ee-input" maxLength={200} placeholder="Stand at gate 2" defaultValue={onRoad(day, time.id, asking.van.id)?.note ?? ''} /></label>
            <button className="ee-btn ee-btn-sun" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Close</button>
          </form>
        </Box>
      )}
      {asking?.what === 'swap' && (
        <Box title={`Change van ${asking.van.number}`} onClose={() => setAsking(null)}>
          <p className="of-mute">All {inVan(riders, asking.van.id).length} of its students move to the van you pick.</p>
          {vans.filter((van) => van.id !== asking.van.id && van.running && !busyWith(day, van.id, time)).map((van) => {
            const who = inVan(riders, asking.van.id);
            const free = van.seats - inVan(riders, van.id).length;
            return (
              <button key={van.id} type="button" className="ee-btn ee-btn-secondary" onClick={() => {
                const told = who.some((rider) => rider.sent);
                setAsking(null);
                void choose(who, van.id).then((problem) => problem || say('ok', told ? `Moved to ${van.number}. Press Send again so students see it.` : `Moved to ${van.number}`));
              }}>{van.number}, {van.type}, {free >= who.length ? count(free, 'free seat') : `${who.length - Math.max(0, free)} too few seats`}</button>
            );
          })}
          <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Close</button>
        </Box>
      )}
      {asking?.what === 'cancel' && (
        <Box title={`Cancel the ${formatClock(time.time)} departure?`} onClose={() => setAsking(null)}>
          {targets.length > 1 && (
            <label>Move the students to
              <select value={asking.to.id} onChange={(event) => setAsking({ what: 'cancel', to: targets.find((item) => item.id === event.target.value)! })}>
                {targets.map((item) => <option key={item.id} value={item.id}>{formatClock(item.time)}{item.gates?.length ? `, ${item.gates.map((gate) => gate.university).join(', ')}` : ''}</option>)}
              </select>
            </label>
          )}
          {missedBy(asking.to, riders).length > 0 && <p className="of-note" data-tone="do">That departure has no time for {missedBy(asking.to, riders).join(', ')}. Its students would go at {formatClock(asking.to.time)}.</p>}
          <p>{count(riders.length, 'student')} will move to <b>{formatClock(asking.to.time)}</b> for {dayWord(day.date, now.date)} and get an alert. You then choose their van there. This can’t be undone.</p>
          <div className="of-two">
            <button type="button" className="ee-btn ee-btn-sun" disabled={busy} onClick={() => void run('cancel_departure', { p_to: asking.to.id }, (told) => `${count(told, 'student')} moved to ${formatClock(asking.to.time)}`).then((ok) => ok && go(`departures/${day.date}`))}>Cancel it</button>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => setAsking(null)}>Keep it</button>
          </div>
        </Box>
      )}
    </>
  );
}

/** A van for an area, a stop or one student. A van out on another trip can't be chosen. */
function VanPick({ day, time, trip, vans, who, label, locked, onPick }: { day: OfficeDay; time: RideTime; trip: Trip; vans: Van[]; who: Rider[]; label: string; locked: boolean; onPick: (van: string | null) => void }) {
  const van = sharedVan(who);
  return (
    <select aria-label={label} className="of-pick" data-empty={who.some((rider) => !rider.van) || undefined} disabled={locked} value={van === undefined ? 'several' : (van ?? '')} onChange={(event) => onPick(event.target.value || null)}>
      {van === undefined && <option value="several" disabled>Several vans</option>}
      <option value="">{van === null ? 'Choose a van' : 'No van'}</option>
      {vans.map((item) => {
        const out = busyWith(day, item.id, time);
        const free = Math.max(0, item.seats - inVan(trip.riders, item.id).length);
        return <option key={item.id} value={item.id} disabled={item.id !== van && (!item.running || Boolean(out))}>{item.number}, {!item.running ? 'not running' : out ? `out at ${formatClock(out.time)}` : `${free} free`}</option>;
      })}
    </select>
  );
}

function Preview({ day, trip, vans, now, onClose }: { day: OfficeDay; trip: Trip; vans: Van[]; now: Now; onClose: () => void }) {
  const rider = trip.riders.find((item) => item.van)!;
  const van = vans.find((item) => item.id === rider.van)!;
  const { late = 0, road = null, note = null } = onRoad(day, trip.time.id, van.id) ?? {};
  const stop = trip.time.stops.find((item) => item.id === rider.stop);
  return (
    <Box title={`What ${rider.name} sees`} onClose={onClose}>
      <div className="of-ride">
        <b>{dayWord(day.date, now.date) === 'today' ? 'Today' : 'Tomorrow'}, {longDate(day.date)}</b>
        <span>Your van</span>
        <span className="of-plate">{van.number}</span>
        <span>{[van.type, van.driver, van.phone].filter(Boolean).join(', ')}</span>
        <strong>{day.kind === 'arrival' ? (stop ? `${stop.name}, ${formatClock(later(stop.time, late))}` : 'No stop') : `Leaves at ${formatClock(leavesFor(trip.time, rider.university))}`}</strong>
        {road && <span>{road}</span>}
        {note && <span>From the office: {note}</span>}
        {late > 0 && <b>Running {late} minutes late</b>}
      </div>
      <p className="of-mute">{trip.sent ? '' : 'They see this once you send it. '}No other vans and no other students’ names are shown.</p>
      <button type="button" className="ee-btn ee-btn-secondary" onClick={onClose}>Close</button>
    </Box>
  );
}
