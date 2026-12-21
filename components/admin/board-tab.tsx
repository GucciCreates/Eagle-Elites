'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '@/components/ui/icons';
import StudentPhoto from '@/components/ui/student-photo';
import { useToaster } from '@/components/ui/toast';
import { adminApi } from '@/lib/admin/api';
import { copyText, shiftState, stopNameOf, toSaved, vanLoads, type BoardShift, type SavedVan, type ShiftState, type VanLoad } from '@/lib/board/day';
import { lateVans, seat, vansAtStops, vansFromStops, type BoardList, type VanPlan } from '@/lib/board/plan';
import { compareByProximity, standbyProximity } from '@/lib/board/standby';
import { addDays, getPakistanDate, getPakistanTime, weekdayOf } from '@/lib/date/pakistan';
import type { TripLeg } from '@/lib/ops/trip-messages';
import type { RunDay } from '@/lib/runs/day-plan';
import { formatTime12 } from '@/lib/time-options';
import { Empty, Pill, Segmented } from './kit';
import { ghostBtn, input, label } from './ui';

type Answer = { day: RunDay | null; published?: { trips: number; riders: number; waiting: number }; whatsapp?: { sent: number; failed: number } };
type Act = (body: Record<string, unknown>, done: (answer: Answer) => string) => Promise<boolean>;
const students = (count: number) => `${count} student${count === 1 ? '' : 's'}`;
const pretty = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const STATE: Record<ShiftState, { tone: 'good' | 'warn' | 'bad' | 'info' | 'muted'; text: string }> = {
  empty: { tone: 'muted', text: 'Nobody yet' },
  published: { tone: 'good', text: 'Students told' },
  approved: { tone: 'good', text: 'Approved' },
  ready: { tone: 'info', text: 'Ready' },
  look: { tone: 'warn', text: 'Needs a look' },
  short: { tone: 'bad', text: 'No van' },
};

/**
 * Today › Board: every arrival shift and departure, with who is going and in
 * which van. Vans are suggested; the office approves what isn't the usual.
 */
export default function BoardTab({ canEdit, onOpenTab }: { canEdit: boolean; onOpenTab: (tab: string) => void }) {
  const say = useToaster();
  const [today] = useState(() => getPakistanDate());
  // From the afternoon on, the office is working on tomorrow.
  const [date, setDate] = useState(() => (getPakistanTime() >= '15:00' ? addDays(getPakistanDate(), 1) : getPakistanDate()));
  const [leg, setLeg] = useState<TripLeg>('morning');
  const [by, setBy] = useState<'sector' | 'area'>('sector');
  const [day, setDay] = useState<RunDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const answer = await adminApi<Answer>('/api/admin/runs', { body: { date } });
    setLoading(false);
    setError(answer.ok ? '' : answer.error);
    if (answer.ok) setDay(answer.day);
  }, [date]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const act: Act = async (body, done) => {
    setBusy(String(body.shift ?? body.action));
    setError('');
    const answer = await adminApi<Answer>('/api/admin/runs', { body: { date, ...body } });
    setBusy('');
    if (!answer.ok) {
      setError(answer.error);
      return false;
    }
    setDay(answer.day);
    say('ok', done(answer));
    return true;
  };

  const board = day?.date === date ? day.board : null;
  const alerts = useMemo(() => (day && board ? alertsOf(day) : []), [day, board]);
  const shifts = board?.shifts ?? [];
  const onLeg = shifts.filter((shift) => shift.leg === leg);
  const going = (list: BoardShift[]) => list.reduce((sum, shift) => sum + shift.lists.reduce((count, item) => count + item.riders.length, 0), 0);
  const arrivingCount = going(shifts.filter((shift) => shift.leg === 'morning'));
  const departingCount = going(shifts.filter((shift) => shift.leg === 'evening'));
  const plannedVans = new Set(shifts.flatMap((shift) => shift.vans.map((van) => van.vanId))).size;
  const untold = shifts.filter((shift) => !shift.published && shift.vans.length > 0 && going([shift]) > 0);
  const changed = shifts.filter((shift) => shift.published && shift.fixes.some((fix) => fix.kind !== 'none'));
  const look = shifts.filter((shift) => ['look', 'short'].includes(shiftState(shift))).length;
  const toSend = untold.length + changed.length;

  return (
    <div className="space-y-4">
      <section aria-label="Choose the day" className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-1.5">
            {[[today, 'Today'], [addDays(today, 1), 'Tomorrow']].map(([value, name]) => (
              <button key={value} type="button" aria-pressed={date === value} onClick={() => setDate(value)} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${date === value ? 'bg-yellow-400 text-black' : 'border border-zinc-700 text-zinc-300'}`}>{name}</button>
            ))}
          </div>
          <label className="min-w-40">
            <span className={label}>Or another day</span>
            <input type="date" min={today} max={addDays(today, 14)} value={date} onChange={(event) => event.target.value && setDate(event.target.value)} className={input} />
          </label>
          <span className="flex-1" />
          {canEdit && board && toSend > 0 && (
            <button type="button" disabled={Boolean(busy)} aria-busy={busy === 'publish-board'} data-loading={busy === 'publish-board' ? 'true' : undefined} onClick={() => void act({ action: 'publish-board' }, (answer) => `Sent. ${students(answer.published?.riders ?? 0)} can see their van${answer.published?.waiting ? `; ${answer.published.waiting} still have none` : ''}.`)} className="ee-btn ee-btn-primary">
              Tell students now
            </button>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3.5">
          <p className="text-sm font-medium text-zinc-200">{pretty(date)}</p>
          {board && date > today && toSend > 0 && (
            <p className="text-xs text-zinc-500">Auto-sends around 9:30 PM the evening before.</p>
          )}
        </div>
        {board && (
          <dl className="mt-3 grid grid-cols-2 divide-y divide-zinc-800 border-t border-zinc-800 pt-3 sm:flex sm:flex-wrap sm:items-center sm:divide-x sm:divide-y-0">
            <div className="flex items-baseline gap-1.5 py-1.5 sm:py-0 sm:pr-5">
              <dd className="ee-mono text-base font-semibold text-white">{arrivingCount}</dd>
              <dt className="text-xs text-zinc-400">Arriving</dt>
            </div>
            <div className="flex items-baseline gap-1.5 py-1.5 sm:px-5 sm:py-0">
              <dd className="ee-mono text-base font-semibold text-white">{departingCount}</dd>
              <dt className="text-xs text-zinc-400">Going home</dt>
            </div>
            <div className="flex items-baseline gap-1.5 py-1.5 sm:px-5 sm:py-0">
              <dd className="ee-mono text-base font-semibold text-white">{plannedVans}</dd>
              <dt className="text-xs text-zinc-400">Vans</dt>
            </div>
            <div className="flex items-center gap-1.5 py-1.5 sm:pl-5 sm:py-0">
              <dt className="sr-only">Status</dt>
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${look ? 'bg-amber-400' : going(shifts) > 0 && toSend === 0 ? 'bg-emerald-400' : 'bg-zinc-500'}`}
              />
              <dd className={`text-xs font-semibold ${look ? 'text-amber-200' : going(shifts) > 0 && toSend === 0 ? 'text-emerald-300' : 'text-zinc-300'}`}>
                {look ? `${look} need${look === 1 ? 's' : ''} a look` : going(shifts) > 0 && toSend === 0 ? 'All told' : 'All clear'}
              </dd>
            </div>
          </dl>
        )}
      </section>

      {error && <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{error} {!day && <button type="button" onClick={() => void load()} className="ml-2 underline">Try again</button>}</p>}
      {alerts.map((text) => <p key={text} role="alert" className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">{text}</p>)}
      {day?.date === date && day.loose.length > 0 && (
        <p className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">
          {students(day.loose.length)} {day.loose.length === 1 ? 'is' : 'are'} on no list: an older time, or an extra day.
          <button type="button" onClick={() => onOpenTab('plan')} className={ghostBtn}>Put them on a shift</button>
        </p>
      )}

      {!day || day.date !== date ? (
        loading && <div className="h-64 animate-pulse rounded-2xl bg-zinc-900/80" aria-label="Loading the board" />
      ) : day.holiday ? (
        <p className="rounded-2xl border border-sky-400/20 bg-sky-400/[0.05] px-5 py-4 text-sm text-sky-100">No service: {day.holiday}.</p>
      ) : !board ? (
        <Empty>
          The board fills itself once sectors, home routes and shifts are set up.{' '}
          <button type="button" onClick={() => onOpenTab('sectors')} className="text-sky-300 underline underline-offset-2">Open Setup › Routes &amp; shifts</button>
        </Empty>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Arrivals or departures" value={leg} onChange={setLeg} options={[{ key: 'morning', label: 'Arrivals' }, { key: 'evening', label: 'Departures' }]} />
            <Segmented label="Group by" value={by} onChange={setBy} options={[{ key: 'sector', label: 'By sector' }, { key: 'area', label: 'By home area' }]} />
          </div>
          {onLeg.length === 0 ? (
            <Empty>No {leg === 'morning' ? 'arrival shifts' : 'departures'} on {weekdayOf(date)}s.</Empty>
          ) : by === 'sector' ? (
            board.sectors.filter((sector) => onLeg.some((shift) => shift.sectorId === sector.id)).map((sector) => {
              const here = onLeg.filter((shift) => shift.sectorId === sector.id);
              return (
                <section key={sector.id} aria-labelledby={`sector-${sector.id}`}>
                  <h2 id={`sector-${sector.id}`} className="mb-2.5 flex items-baseline gap-2 text-lg font-semibold text-white">{sector.name} <span className="text-sm font-normal text-zinc-400">{students(going(here))}</span></h2>
                  <div className="grid gap-3">
                    {here.map((shift) => <ShiftCard key={`${date}:${shift.id}`} shift={shift} day={day} sector={sector.name} canEdit={canEdit} busy={busy} act={act} />)}
                  </div>
                </section>
              );
            })
          ) : (
            <ByArea day={day} shifts={onLeg} />
          )}
        </>
      )}
    </div>
  );
}

/** Vans that can't make it in time, are in maintenance, or whose driver is away. */
function alertsOf(day: RunDay): string[] {
  const van = new Map(day.vans.map((item) => [item.id, item]));
  const driver = new Map(day.drivers.map((item) => [item.id, item]));
  const trips = (day.board?.shifts ?? []).flatMap((shift) => shift.vans.flatMap((plan) => {
    const list = shift.lists.find((item) => item.runId === plan.runId);
    return list ? [{ van: plan, list, number: van.get(plan.vanId)?.number ?? 'A van', driver: driver.get(plan.driverId)?.name ?? 'A driver' }] : [];
  }));
  const out = [...new Set(trips.filter((trip) => van.get(trip.van.vanId)?.out).map((trip) => `${trip.number} is out of service but still has students. Change the van.`))];
  const away = [...new Set(trips.filter((trip) => driver.get(trip.van.driverId)?.away).map((trip) => `${trip.driver} is on leave but still drives ${trip.number}. Change the driver.`))];
  // The driver counted before leaving: too many or too few means someone is in the wrong van, or missing.
  const counted = day.trips.flatMap((trip) => {
    if (trip.headcount === null || !trips.some((item) => item.van.runId === trip.runId && item.van.vanId === trip.vanId)) return [];
    const on = day.runs.flatMap((run) => run.riders).filter((rider) => rider.tripId === trip.id && rider.status === 'boarded').length;
    const run = day.runs.find((item) => item.id === trip.runId);
    return on === trip.headcount ? [] : [`${van.get(trip.vanId ?? '')?.number ?? 'A van'} (${run?.name ?? 'a shift'}): the driver counted ${trip.headcount} inside, but ${on} ${on === 1 ? 'is' : 'are'} marked on board. Call the driver.`];
  });
  return [...counted, ...out, ...away, ...lateVans(trips).map((item) => item.text)];
}

/* ---------- one shift ---------- */

function ShiftCard({ shift, day, sector, canEdit, busy, act }: { shift: BoardShift; day: RunDay; sector: string; canEdit: boolean; busy: string; act: Act }) {
  const [editing, setEditing] = useState(false);
  const state = shiftState(shift);
  const seatsOf = (id: string) => day.vans.find((van) => van.id === id)?.seats ?? 0;
  const loads = vanLoads(shift, seatsOf);
  const total = shift.lists.reduce((sum, list) => sum + list.riders.length, 0);
  const quiet = shift.lists.filter((list) => !list.riders.length);
  const weekday = weekdayOf(day.date);
  const working = busy === shift.id;
  const approve = (vans: SavedVan[], every: boolean) =>
    act({ action: 'approve', shift: shift.id, vans, every }, (answer) => `${shift.name} approved${every ? ` for every ${weekday}` : ''}.${answer.published ? ' Students have been told.' : ''}`);
  const onRoad = shift.vans.some((van) => van.started);
  const accent: Record<ShiftState, string> = {
    short: 'border-l-red-400',
    look: 'border-l-amber-400',
    published: 'border-l-emerald-400',
    approved: 'border-l-emerald-400',
    ready: 'border-l-yellow-400/70',
    empty: 'border-l-zinc-700',
  };
  const hasShort = shift.fixes.some((fix) => fix.kind === 'none');

  return (
    <article aria-label={`${sector} ${shift.name}`} className={`rounded-2xl border border-zinc-800 border-l-[3px] bg-zinc-900/80 p-4 sm:p-5 ${accent[state]}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-white">{shift.name}</h3>
            <span className="ee-mono rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-0.5 text-xs font-semibold text-yellow-200">{formatTime12(shift.time)}</span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">{students(total)}{total > 0 && ` · ${shift.vans.length} van${shift.vans.length === 1 ? '' : 's'}`}</p>
        </div>
        {shift.chosen === 'app' && <Pill tone="warn">Chosen by the app</Pill>}
        <Pill tone={STATE[state].tone}>{STATE[state].text}</Pill>
      </div>

      {shift.fixes.length > 0 && (
        <div className={`mt-3 flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${hasShort ? 'border-red-500/25 bg-red-500/[0.06]' : 'border-amber-400/25 bg-amber-400/[0.05]'}`}>
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <Icon name="alert" size={16} className={`mt-0.5 shrink-0 ${hasShort ? 'text-red-300' : 'text-amber-200'}`} />
            <ul className="grid gap-1 text-[13.5px] leading-relaxed text-amber-50">{shift.fixes.map((fix) => <li key={`${fix.runId}:${fix.kind}:${fix.text}`} className={fix.kind === 'none' ? 'text-red-200' : ''}>{fix.text}</li>)}</ul>
          </div>
          {canEdit && total > 0 && !editing && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {(shift.fixes.some((fix) => fix.kind !== 'none') || shift.chosen === 'app') && shift.vans.length > 0 && (
                <>
                  <button type="button" disabled={Boolean(busy)} aria-busy={working} data-loading={working ? 'true' : undefined} onClick={() => void approve(toSaved(shift.vans), false)} className="ee-btn ee-btn-primary !min-h-9 !px-3.5 !text-xs">Approve</button>
                  <button type="button" disabled={Boolean(busy)} onClick={() => void approve(toSaved(shift.vans), true)} aria-label={`Approve for every ${weekday}`} className="ee-btn ee-btn-secondary !min-h-9 !px-3 !text-xs">Every {weekday}</button>
                </>
              )}
              <button type="button" disabled={Boolean(busy)} onClick={() => setEditing(true)} aria-label="Change vans" className={`${ghostBtn} min-h-9 px-3 text-xs`}>Change</button>
            </div>
          )}
        </div>
      )}
      {canEdit && total > 0 && !editing && shift.fixes.length === 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {shift.chosen === 'app' && shift.vans.length > 0 && (
            <>
              <button type="button" disabled={Boolean(busy)} aria-busy={working} data-loading={working ? 'true' : undefined} onClick={() => void approve(toSaved(shift.vans), false)} className="ee-btn ee-btn-primary">Approve</button>
              <button type="button" disabled={Boolean(busy)} onClick={() => void approve(toSaved(shift.vans), true)} className="ee-btn ee-btn-secondary">Approve for every {weekday}</button>
            </>
          )}
          <button type="button" disabled={Boolean(busy)} onClick={() => setEditing(true)} className={`${ghostBtn} min-h-11`}>Change vans</button>
          {shift.chosen === 'weekday' && (
            <span className="text-xs text-zinc-400">
              Same vans every {weekday}.{' '}
              <button type="button" disabled={Boolean(busy)} onClick={() => void act({ action: 'forget', shift: shift.id }, () => `The app suggests the vans for ${shift.name} again.`)} className="min-h-9 text-sky-300 underline underline-offset-2">Stop</button>
            </span>
          )}
        </div>
      )}
      {editing && <VanEditor shift={shift} day={day} busy={working} onRoad={onRoad} onClose={() => setEditing(false)} onSave={async (vans, every) => (await approve(vans, every)) && setEditing(false)} />}

      {total > 0 && !editing && (
        <div className="mt-4 grid items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {loads.vans.map((load) => <VanCard key={`${load.van.runId}:${load.van.vanId}`} load={load} shift={shift} day={day} sector={sector} />)}
          {loads.waiting.length > 0 && <VanCard load={{ van: null, riders: loads.waiting }} shift={shift} day={day} sector={sector} />}
        </div>
      )}
      {quiet.length > 0 && <p className="mt-3 text-xs text-zinc-500">Nobody from {quiet.map((list) => list.name).join(', ')}.</p>}
    </article>
  );
}

function VanCard({ load, shift, day, sector }: { load: { van: VanPlan | null; riders: VanLoad['riders'] }; shift: BoardShift; day: RunDay; sector: string }) {
  const van = day.vans.find((item) => item.id === load.van?.vanId);
  const driver = day.drivers.find((item) => item.id === load.van?.driverId);
  const lists = [...new Set(load.riders.map((rider) => rider.list.name))];
  const seats = van?.seats ?? 0;
  const over = load.van !== null && load.riders.length > seats;
  const full = load.van !== null && load.riders.length === seats;
  return (
    <section aria-label={van ? `Van ${van.number}` : 'Students without a van'} className={`rounded-xl border p-3.5 ${load.van ? 'border-zinc-800 bg-zinc-950/60' : 'border-red-500/30 bg-red-500/[0.05]'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {van ? (
            <h4 className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-sm font-semibold text-white">
              <Icon name="bus" size={14} className="shrink-0 text-yellow-300" />
              <span className="ee-mono truncate">{van.number}</span>
            </h4>
          ) : (
            <h4 className="text-[15px] font-semibold text-red-200">No van</h4>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
            <span className="truncate">{load.van ? (driver?.name ?? 'Driver not set') : 'Choose one with “Change vans”'}</span>
            {load.van && van?.standbyLabel && (
              <span className="rounded-md border border-zinc-800 bg-zinc-900/70 px-1.5 py-0.5 text-[11px] text-zinc-400">Standby: {van.standbyLabel}</span>
            )}
          </div>
        </div>
        {load.van ? (
          <span className={`ee-mono shrink-0 text-sm font-semibold tabular-nums ${over ? 'text-red-300' : full ? 'text-amber-200' : 'text-zinc-300'}`}>
            {load.riders.length}/{seats}
          </span>
        ) : (
          <Pill tone="bad">{load.riders.length}</Pill>
        )}
      </div>
      {load.van && (
        <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-zinc-800">
          <div className={`h-full rounded-full ${over ? 'bg-red-400' : full ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, (load.riders.length / Math.max(1, seats)) * 100)}%` }} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {lists.length ? (
          lists.map((name) => (
            <span key={name} className="rounded-md border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 text-xs font-medium text-zinc-200">
              {name}
            </span>
          ))
        ) : (
          <span className="text-xs text-zinc-500">Nobody yet</span>
        )}
      </div>
      <ListActions riders={load.riders} van={van?.number ?? null} driver={driver?.name ?? null} shift={shift} day={day} sector={sector} />
    </section>
  );
}

/** The names, and the button that copies them for the driver. */
function ListActions({ riders, van, driver, shift, day, sector }: { riders: VanLoad['riders']; van: string | null; driver: string | null; shift: BoardShift; day: RunDay; sector: string }) {
  const say = useToaster();
  const [open, setOpen] = useState(false);
  const campusName = (id: string | null | undefined) => day.campuses.find((campus) => campus.id === id)?.name ?? 'Campus not set';
  const copy = async () => {
    const text = copyText({ day: pretty(day.date), shift, sector, van, driver, riders, campusName, clock: formatTime12, copiedAt: formatTime12(getPakistanTime()) });
    try {
      await navigator.clipboard.writeText(text);
      say('ok', 'List copied. Paste it in WhatsApp.');
    } catch {
      say('error', 'This browser didn’t allow copying. Open the names and select them instead.');
    }
  };
  if (!riders.length) return null;
  const place = (rider: VanLoad['riders'][number]) => (shift.leg === 'morning' ? stopNameOf(rider) : campusName(rider.campusId));
  const groups = [...new Set(riders.map((rider) => `${rider.time ?? ''}|${place(rider)}`))].map((key) => ({ key, time: key.split('|')[0], place: key.split('|')[1], riders: riders.filter((rider) => `${rider.time ?? ''}|${place(rider)}` === key) }));
  return (
    <div className="mt-3 border-t border-zinc-800 pt-2.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          className="inline-flex min-h-9 flex-1 items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600"
        >
          <span>Students ({riders.length})</span>
          <Icon name={open ? 'minus' : 'plus'} size={14} className="shrink-0 text-zinc-400" />
        </button>
        <button type="button" onClick={() => void copy()} className={`${ghostBtn} min-h-9 shrink-0 px-3 text-xs`}>
          <Icon name="copy" size={14} /> Copy list
        </button>
      </div>
      {open && (
        <div className="mt-3 grid gap-3 border-l border-zinc-800 pl-3">
          {groups.map((group) => (
            <div key={group.key}>
              <p className="flex justify-between gap-3 text-xs font-medium text-zinc-400"><span>{group.place}</span><span className="ee-mono">{group.time && formatTime12(group.time)}</span></p>
              <ul className="mt-1.5 grid gap-1.5">
                {group.riders.map((rider) => (
                  <li key={rider.id} className="flex items-center justify-between gap-3 text-sm text-zinc-100">
                    <span className="flex min-w-0 items-center gap-2">
                      {rider.photoPath && <StudentPhoto name={rider.name} path={rider.photoPath} size="xs" />}
                      <span className="min-w-0 truncate">{rider.name}</span>
                    </span>
                    <span className="shrink-0 text-xs leading-5 text-zinc-500">{shift.leg === 'morning' ? campusName(rider.campusId) : stopNameOf(rider)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- changing vans ---------- */

type Choice = Map<string, Map<string, string[]>>;

/** Each stop's van. A home route's stops can go in different vans, whole stops at a time. */
function VanEditor({ shift, day, busy, onRoad, onClose, onSave }: { shift: BoardShift; day: RunDay; busy: boolean; onRoad: boolean; onClose: () => void; onSave: (vans: SavedVan[], every: boolean) => void }) {
  const lists = shift.lists.filter((list) => list.riders.length);
  const [choice, setChoice] = useState<Choice>(() => new Map(lists.map((list) => [list.runId, vansAtStops(shift.vans, list)])));
  const [drivers, setDrivers] = useState<Record<string, string>>(() => Object.fromEntries(shift.vans.map((van) => [van.vanId, van.driverId])));
  const [every, setEvery] = useState(false);
  const pool = day.vans.map((van) => ({
    id: van.id,
    number: van.number,
    seats: van.seats,
    driverId: van.usualDriverId,
    homeRouteId: van.homeRouteId ?? null,
    sectorId: van.sectorId ?? null,
    standby: van.standby ?? null,
  }));
  const seatsOf = (id: string) => pool.find((van) => van.id === id)?.seats ?? 0;
  const numberOf = (id: string) => pool.find((van) => van.id === id)?.number ?? 'Van';
  const driverOf = (id: string) => drivers[id] ?? day.drivers.find((driver) => driver.id === day.vans.find((van) => van.id === id)?.usualDriverId && !driver.away)?.id ?? '';
  const near = () => false;
  const sortedVansFor = (list: BoardList) =>
    [...day.vans].sort((a, b) => {
      if (a.out !== b.out) return Number(a.out) - Number(b.out);
      const pa = pool.find((item) => item.id === a.id)!;
      const pb = pool.find((item) => item.id === b.id)!;
      const proxA = standbyProximity(pa, list, [], { small: 0, near });
      const proxB = standbyProximity(pb, list, [], { small: 0, near });
      return compareByProximity(pa, pb, proxA, proxB, false);
    });
  // Keep each van's own list where it still takes someone from it, so its trip stays the same one.
  const vans = vansFromStops(lists, choice, pool, driverOf).map((van) => {
    const before = shift.vans.find((item) => item.vanId === van.vanId);
    return before && van.loads.some((load) => load.runId === before.runId) ? { ...van, runId: before.runId, started: before.started } : van;
  });
  const seating = seat(vans, lists, seatsOf);
  const waiting = [...seating.short.values()].reduce((sum, count) => sum + count, 0);
  const others = (day.board?.shifts ?? []).filter((item) => item.id !== shift.id).flatMap((item) => item.vans.flatMap((van) => item.lists.filter((list) => list.runId === van.runId).map((list) => ({ van, list, number: numberOf(van.vanId), driver: day.drivers.find((driver) => driver.id === van.driverId)?.name ?? 'A driver' }))));
  const mine = vans.map((van) => ({ van, list: lists.find((list) => list.runId === van.runId)!, number: numberOf(van.vanId), driver: day.drivers.find((driver) => driver.id === van.driverId)?.name ?? 'A driver' }));
  const late = lateVans([...mine, ...others]).filter((item) => item.runIds.some((id) => lists.some((list) => list.runId === id)));
  const noDriver = vans.filter((van) => !van.driverId);
  const set = (list: BoardList, stopIds: string[], vanIds: string[]) =>
    setChoice((current) => new Map(current).set(list.runId, new Map([...(current.get(list.runId) ?? [])].map(([stop, now]) => [stop, stopIds.includes(stop) ? vanIds : now]))));

  return (
    <div className="mt-4 grid gap-4 rounded-xl border border-zinc-700 bg-zinc-950/60 p-3 sm:p-4">
      {onRoad && <p className="text-sm text-amber-200">One of these vans is already on the road. Its students stay with it.</p>}
      {lists.map((list) => {
        const stops = choice.get(list.runId)!;
        const values = [...stops.values()].map((ids) => ids.join('+'));
        const same = values.every((value) => value === values[0]) ? values[0] : 'mixed';
        const inUse = [...new Set(values)].filter((value) => value.includes('+'));
        const options = (
          <>
            <option value="">No van</option>
            {inUse.map((value) => <option key={value} value={value}>{value.split('+').map(numberOf).join(' and ')}</option>)}
            {sortedVansFor(list).map((van) => (
              <option key={van.id} value={van.id} disabled={van.out}>
                {van.number} · {van.seats} seats{van.standbyLabel ? ` · Standby: ${van.standbyLabel}` : ''}{van.out ? ' (out of service)' : ''}
              </option>
            ))}
          </>
        );
        return (
          <fieldset key={list.runId} className="min-w-0">
            <legend className="text-sm font-semibold text-white">{list.name} <span className="font-normal text-zinc-400">· {students(list.riders.length)}</span></legend>
            <label className="mt-1.5 flex items-center gap-3 text-sm text-zinc-300">
              <span className="min-w-0 flex-1">All stops</span>
              <select aria-label={`Van for all of ${list.name}`} value={same} onChange={(event) => set(list, list.stops.map((stop) => stop.id), event.target.value ? event.target.value.split('+') : [])} className={`${input} !w-44`}>
                {same === 'mixed' && <option value="mixed" disabled>Different vans</option>}
                {options}
              </select>
            </label>
            {list.stops.length > 1 && (
              <details className="mt-1" open={same === 'mixed'}>
                <summary className="flex min-h-10 cursor-pointer items-center text-xs text-sky-300">Choose stop by stop</summary>
                <ul className="divide-y divide-zinc-800">
                  {list.stops.map((stop) => (
                    <li key={stop.id} className="flex items-center gap-3 py-1.5 text-sm">
                      <span className="min-w-0 flex-1 truncate text-zinc-200">{stop.name} <span className="text-zinc-500">{list.riders.filter((rider) => rider.stopId === stop.id).length}</span></span>
                      <select aria-label={`Van for ${stop.name}`} value={(stops.get(stop.id) ?? []).join('+')} onChange={(event) => set(list, [stop.id], event.target.value ? event.target.value.split('+') : [])} className={`${input} !w-44`}>{options}</select>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </fieldset>
        );
      })}
      <div>
        <h4 className="text-sm font-semibold text-white">Vans used</h4>
        <ul className="mt-1.5 grid gap-2">
          {vans.map((van) => {
            const taken = seating.taken.get(van.vanId) ?? 0;
            return (
              <li key={van.vanId} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="ee-mono min-w-24 font-semibold text-zinc-100">{numberOf(van.vanId)}</span>
                <span className={`ee-mono text-xs ${taken >= seatsOf(van.vanId) ? 'text-amber-200' : 'text-zinc-400'}`}>{taken}/{seatsOf(van.vanId)}</span>
                <select aria-label={`Driver of ${numberOf(van.vanId)}`} value={driverOf(van.vanId)} onChange={(event) => setDrivers((current) => ({ ...current, [van.vanId]: event.target.value }))} className={`${input} min-w-0 flex-1 basis-40`}>
                  <option value="">Choose a driver…</option>
                  {day.drivers.map((driver) => <option key={driver.id} value={driver.id} disabled={driver.away}>{driver.name}{driver.standbyLabel ? ` · Standby: ${driver.standbyLabel}` : ''}{driver.away ? ' (on leave)' : ''}</option>)}
                </select>
              </li>
            );
          })}
          {!vans.length && <li className="text-sm text-zinc-500">None yet.</li>}
        </ul>
      </div>
      {late.map((item) => <p key={item.text} role="alert" className="text-sm text-amber-200">{item.text}</p>)}
      {waiting > 0 && <p role="alert" className="text-sm text-red-200">{students(waiting)} still without a seat.</p>}
      {noDriver.length > 0 && <p className="text-sm text-red-200">Choose a driver for {noDriver.map((van) => numberOf(van.vanId)).join(', ')}.</p>}
      <label className="flex min-h-11 items-center gap-2.5 text-sm text-zinc-200"><input type="checkbox" checked={every} onChange={(event) => setEvery(event.target.checked)} className="h-4 w-4 accent-yellow-400" /> Use these vans every {weekdayOf(day.date)}</label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || noDriver.length > 0 || vans.length === 0} aria-busy={busy} data-loading={busy ? 'true' : undefined} onClick={() => onSave(toSaved(vans), every)} className="ee-btn ee-btn-primary">{shift.published ? 'Save and tell students' : 'Save vans'}</button>
        <button type="button" onClick={onClose} className={`${ghostBtn} min-h-11`}>Cancel</button>
      </div>
    </div>
  );
}

/* ---------- by home area ---------- */

/** The same lists the other way round: for each home route, every shift it has students on. */
function ByArea({ day, shifts }: { day: RunDay; shifts: BoardShift[] }) {
  const board = day.board!;
  const seatsOf = (id: string) => day.vans.find((van) => van.id === id)?.seats ?? 0;
  const loads = new Map(shifts.map((shift) => [shift.id, vanLoads(shift, seatsOf)]));
  const routes = board.homeRoutes.map((route) => ({
    ...route,
    rows: shifts.flatMap((shift) => {
      const list = shift.lists.find((item) => item.homeRouteId === route.id);
      return list?.riders.length ? [{ shift, list }] : [];
    }),
  }));
  const areas = [...new Set(routes.map((route) => route.areaId))].map((id) => ({ id, name: board.areas.find((area) => area.id === id)?.name ?? 'Other home routes', routes: routes.filter((route) => route.areaId === id && route.rows.length) })).filter((area) => area.routes.length);
  if (!areas.length) return <Empty>Nobody has booked yet.</Empty>;
  return areas.map((area) => (
    <section key={area.id ?? 'none'} aria-label={area.name}>
      <h2 className="mb-2.5 flex items-baseline gap-2 text-lg font-semibold text-white">{area.name} <span className="text-sm font-normal text-zinc-400">{students(area.routes.reduce((sum, route) => sum + route.rows.reduce((count, row) => count + row.list.riders.length, 0), 0))}</span></h2>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {area.routes.map((route) => (
          <article key={route.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
            <h3 className="font-semibold text-white">{route.name}</h3>
            <ul className="mt-2 divide-y divide-zinc-800">
              {route.rows.map(({ shift, list }) => {
                const load = loads.get(shift.id)!;
                const vans = load.vans.filter((item) => item.riders.some((rider) => rider.list.runId === list.runId));
                const waiting = load.waiting.filter((rider) => rider.list.runId === list.runId).length;
                const mine = [...load.vans.flatMap((item) => item.riders), ...load.waiting].filter((rider) => rider.list.runId === list.runId);
                const sector = board.sectors.find((item) => item.id === shift.sectorId)?.name ?? '';
                return (
                  <li key={shift.id} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <p className="min-w-0 text-sm text-zinc-100"><span className="ee-mono">{formatTime12(shift.time)}</span> · {sector} <span className="text-zinc-500">({shift.name})</span></p>
                      <span className="ee-mono shrink-0 text-sm text-zinc-300">{list.riders.length}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">{vans.map((item) => day.vans.find((van) => van.id === item.van.vanId)?.number).join(', ')}{waiting > 0 && <span className="text-red-200">{vans.length ? ' · ' : ''}{waiting} without a van</span>}</p>
                    <ListActions riders={mine} van={waiting ? null : vans.map((item) => day.vans.find((van) => van.id === item.van.vanId)?.number ?? 'Van').join(' and ')} driver={vans.length === 1 && !waiting ? (day.drivers.find((driver) => driver.id === vans[0].van.driverId)?.name ?? null) : null} shift={shift} day={day} sector={sector} />
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
    </section>
  ));
}
