'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '@/components/ui/icons';
import { useToaster } from '@/components/ui/toast';
import { adminApi } from '@/lib/admin/api';
import { expected, type DayRider, type LooseRider, type RunDay } from '@/lib/runs/day-plan';
import { runStart, samePlace, vanClashes } from '@/lib/runs/plan';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { genderWord, seatingCount } from '@/lib/seating';
import { formatTime12 } from '@/lib/time-options';
import { Empty, Panel, Pill } from './kit';
import { ghostBtn, input } from './ui';

type Answer = { day: RunDay | null; published?: { trips: number; riders: number; waiting: number }; whatsapp?: { sent: number; failed: number }; moved?: number; failed?: { studentId: string; reason: string }[] };
/** One van on one run. `tripId` is set once it has been published. */
type Pick = { key: string; runId: string; vanId: string; driverId: string; tripId: string | null; locked: boolean };
type OwnTrips = { trips: RunDay['trips']; suggested: RunDay['suggested'] };
type RunOfDay = RunDay['runs'][number];

const LEG_TITLE: Record<TripLeg, string> = { morning: 'Morning runs', evening: 'Return runs' };
const LEG_WORD: Record<TripLeg, string> = { morning: 'Morning', evening: 'Return' };
const people = (count: number) => `${count} rider${count === 1 ? '' : 's'}`;
const legKey = (studentId: string, leg: TripLeg) => `${studentId}:${leg}`;

/** Runs made from shifts have their own screen, Today › Board. */
const byHand = (day: RunDay) => {
  const onBoard = new Set((day.board?.shifts ?? []).flatMap((shift) => shift.lists.map((list) => list.runId)));
  return { onBoard, runs: day.runs.filter((run) => !onBoard.has(run.id)), trips: day.trips.filter((trip) => !onBoard.has(trip.runId)), suggested: day.suggested.filter((item) => !onBoard.has(item.runId)) };
};

const picksOf = (whole: RunDay): Pick[] => picksFrom(byHand(whole));
const picksFrom = (day: OwnTrips): Pick[] => [
  ...day.trips.map((trip) => ({ key: trip.id, runId: trip.runId, vanId: trip.vanId ?? '', driverId: trip.driverId ?? '', tripId: trip.id, locked: Boolean(trip.startedAt) })),
  ...day.suggested.map((item) => ({ key: `${item.runId}:${item.vanId}`, runId: item.runId, vanId: item.vanId, driverId: item.driverId, tripId: null, locked: false })),
];

/**
 * Today › Plan, once the office has runs: which vans go on each run, riders
 * who still need one, then publish. Suggested vans are filled in to start with.
 */
export default function RunDayPlanner({ date, canPublish, onLoaded, onPublished }: { date: string; canPublish: boolean; onLoaded: (day: RunDay | null) => void; onPublished?: () => void }) {
  const say = useToaster();
  const [day, setDay] = useState<RunDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'publish' | 'assign' | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [touched, setTouched] = useState(false);
  /** "student:leg" → the van the office wants them in. */
  const [places, setPlaces] = useState<Record<string, string>>({});
  const [done, setDone] = useState('');

  const show = useCallback(
    (next: RunDay | null, keepEdits = false) => {
      setDay(next);
      onLoaded(next);
      if (next && !keepEdits) {
        setPicks(picksOf(next));
        setPlaces({});
        setTouched(false);
      }
    },
    [onLoaded],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const answer = await adminApi<Answer>('/api/admin/runs', { body: { date } });
    setLoading(false);
    if (!answer.ok) {
      setError(answer.error);
      return;
    }
    show(answer.day);
  }, [date, show]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const van = useMemo(() => new Map((day?.vans ?? []).map((item) => [item.id, item])), [day]);
  const driver = useMemo(() => new Map((day?.drivers ?? []).map((item) => [item.id, item])), [day]);

  if (loading && !day) return <div className="h-40 animate-pulse rounded-2xl bg-zinc-900/80" aria-label="Loading runs" />;
  if (error && !day) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/20 bg-red-500/[0.05] px-5 py-4 text-sm text-red-200">
        Couldn’t load the runs: {error}
        <button type="button" onClick={() => void load()} className={ghostBtn}>Try again</button>
      </div>
    );
  }
  // No runs yet, or the database update isn't in: the planner below covers the day.
  if (!day || (!day.inUse && !day.trips.length)) return null;
  if (day.holiday) return <p className="rounded-2xl border border-sky-400/20 bg-sky-400/[0.05] px-5 py-4 text-sm text-sky-100">No service: {day.holiday}. Nothing to plan.</p>;

  const edit = (change: (list: Pick[]) => Pick[]) => {
    setPicks(change);
    setTouched(true);
    setDone('');
  };
  const pickedFor = (runId: string) => picks.filter((pick) => pick.runId === runId);
  const own = byHand(day);
  const saved = new Map(own.trips.map((trip) => [trip.id, trip]));
  const changed = picks.filter((pick) => !pick.tripId || saved.get(pick.tripId)?.vanId !== pick.vanId || saved.get(pick.tripId)?.driverId !== pick.driverId);
  // A published van that was swapped or removed comes off the run.
  const drop = own.trips.filter((trip) => !picks.some((pick) => pick.tripId === trip.id && pick.vanId === trip.vanId)).map((trip) => trip.id);
  const unfinished = picks.some((pick) => !pick.vanId || !pick.driverId);
  const asTrip = (pick: { runId: string; vanId: string; driverId: string }) => ({ runId: pick.runId, van: { id: pick.vanId, number: van.get(pick.vanId)?.number ?? 'A van', seats: van.get(pick.vanId)?.seats ?? 0, driverId: pick.driverId, driverName: driver.get(pick.driverId)?.name ?? 'A driver' } });
  const chosen = picks.filter((pick) => pick.vanId && pick.driverId).map(asTrip);
  // The board checks its own vans; here, only whether one of these is also busy there.
  const onShifts = (day.board?.shifts ?? []).flatMap((shift) => shift.vans.map(asTrip));
  const clashes = [...new Set([...vanClashes(day.runs, chosen), ...(chosen.length ? onShifts.flatMap((trip) => vanClashes(day.runs, [...chosen, trip])) : [])])];
  // A driver on runs sees only runs, so riders left on the older list for them would be missed.
  const hidden = day.older.filter((row) => picks.some((pick) => pick.vanId && (pick.vanId === row.vanId || pick.driverId === row.driverId)));
  const riders = own.runs.reduce((sum, run) => sum + expected(run.riders), 0);
  const waiting = own.runs.reduce((sum, run) => sum + run.riders.filter((rider) => !rider.tripId && !rider.off && rider.status === 'booked').length, 0);
  const placeList = Object.entries(places);
  const anything = changed.length + drop.length + placeList.length > 0 || (waiting > 0 && picks.length > 0);

  const publish = async () => {
    setBusy('publish');
    setError('');
    const answer = await adminApi<Answer>('/api/admin/runs', {
      body: {
        date,
        action: 'publish',
        trips: changed.map((pick) => ({ run_id: pick.runId, coaster_id: pick.vanId, driver_id: pick.driverId })),
        drop,
        places: placeList.flatMap(([key, vanId]) => {
          const [studentId, leg] = key.split(':');
          const run = day.runs.find((item) => item.leg === leg && item.riders.some((rider) => rider.id === studentId));
          return run ? [{ student_id: studentId, run_id: run.id, coaster_id: vanId }] : [];
        }),
      },
    });
    setBusy(null);
    if (!answer.ok) {
      setError(answer.error);
      return;
    }
    show(answer.day);
    const result = answer.published;
    setDone(`Published ${result?.trips ?? 0} van trip${result?.trips === 1 ? '' : 's'} for ${people(new Set(answer.day?.runs.flatMap((run) => run.riders.filter((rider) => rider.tripId).map((rider) => rider.id))).size)}.${result?.waiting ? ` ${result.waiting} still need a van.` : ''}${answer.whatsapp ? ` WhatsApp: ${answer.whatsapp.sent} sent${answer.whatsapp.failed ? `, ${answer.whatsapp.failed} failed` : ''}.` : ''}`);
    onPublished?.();
  };

  const assign = async (list: { studentId: string; morning: string | null; evening: string | null; extraId: string | null }[]) => {
    setBusy('assign');
    setError('');
    const answer = await adminApi<Answer>('/api/admin/runs', { body: { date, action: 'assign', riders: list } });
    setBusy(null);
    if (!answer.ok) {
      setError(answer.error);
      return;
    }
    // Vans chosen but not published yet stay as they are.
    show(answer.day, touched);
    if (answer.failed?.length) setError(`${people(answer.failed.length)} couldn’t be moved: ${answer.failed[0].reason}`);
    if (answer.moved) say('ok', `${people(answer.moved)} put on a run. Publish to give ${answer.moved === 1 ? 'them a seat' : 'them seats'}.`);
  };

  return (
    <div className="space-y-5">
 {own.onBoard.size > 0 && <p className="rounded-xl border border-sky-400/20 bg-sky-400/[0.05] px-4 py-3 text-sm text-sky-100">Vans for your shifts are on Today › Board. This page is for students who are on no list yet{own.runs.length ? ', and for runs made by hand' : ''}.</p>}
      {(own.runs.length > 0 || own.onBoard.size === 0) && <section aria-labelledby="run-day-title" className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 id="run-day-title" className="text-lg font-semibold text-white">Vans for each run</h2>
            <p className="mt-0.5 text-sm text-zinc-400">
              {people(riders).replace('rider', 'seat')} needed · {picks.length} van trip{picks.length === 1 ? '' : 's'}
              {waiting > 0 && <span className="text-amber-200"> · {waiting} without a van yet</span>}
            </p>
          </div>
          {canPublish ? (
            <button type="button" onClick={() => void publish()} disabled={Boolean(busy) || !anything || unfinished || clashes.length > 0} aria-busy={busy === 'publish'} data-loading={busy === 'publish' ? 'true' : undefined} className="ee-btn ee-btn-primary">
              {anything ? 'Publish runs' : 'Everything is published'}
            </button>
          ) : (
            <p className="text-xs text-zinc-500">Only owners and operations staff can publish.</p>
          )}
        </div>
        {canPublish && anything && <p className="mt-3 text-xs text-zinc-400">Publishing gives every rider a seat and sends each one their van, driver and time on WhatsApp.</p>}
        {clashes.map((clash) => (
          <p key={clash} role="alert" className="mt-3 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{clash}</p>
        ))}
        {hidden.length > 0 && (
          <p role="alert" className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">
            {hidden.slice(0, 4).map((row) => row.name).join(', ')}
            {hidden.length > 4 && ` and ${hidden.length - 4} more`} {hidden.length === 1 ? 'is' : 'are'} on the older list with one of these vans or drivers. The driver’s app shows only runs, so put them on a run or in another van first.
          </p>
        )}
        {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{error}</p>}
        {done && <p role="status" className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.05] px-4 py-3 text-sm text-emerald-100">{done}</p>}
      </section>}

      {day.loose.length > 0 && <NeedARun key={`${date}:${day.loose.map((rider) => rider.studentId).join()}`} day={day} canEdit={canPublish} busy={busy === 'assign'} onAssign={(list) => void assign(list)} />}

      {(['morning', 'evening'] as const).map((leg) => {
        const runs = own.runs.filter((run) => run.leg === leg);
        // Everything on the board: nothing to show here.
        if (!runs.length && own.onBoard.size) return null;
        return (
          <section key={leg} aria-labelledby={`runs-${leg}`}>
            <h2 id={`runs-${leg}`} className="mb-2.5 text-sm font-semibold text-zinc-200">{LEG_TITLE[leg]}</h2>
            {runs.length === 0 ? (
              <Empty>No {leg === 'morning' ? 'morning' : 'return'} runs go this day.</Empty>
            ) : (
              <div className="grid items-start gap-3 xl:grid-cols-2">
                {runs.map((run) => (
                  <RunOfDayCard key={run.id} run={run} day={day} picks={pickedFor(run.id)} places={places} canEdit={canPublish && !busy} onEdit={edit} onPlace={(studentId, vanId) => setPlaces((current) => ({ ...current, [legKey(studentId, leg)]: vanId }))} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function RunOfDayCard({
  run,
  day,
  picks,
  places,
  canEdit,
  onEdit,
  onPlace,
}: {
  run: RunOfDay;
  day: RunDay;
  picks: Pick[];
  places: Record<string, string>;
  canEdit: boolean;
  onEdit: (change: (list: Pick[]) => Pick[]) => void;
  onPlace: (studentId: string, vanId: string) => void;
}) {
  const need = expected(run.riders);
  const runSeating = seatingCount(run.riders.filter((rider) => expected([rider]) > 0));
  const seatsOf = (vanId: string) => day.vans.find((van) => van.id === vanId)?.seats ?? 0;
  const seats = picks.reduce((sum, pick) => sum + seatsOf(pick.vanId), 0);
  const start = runStart(run);
  // One line per stop, with 0 kept in: the office sees which stops nobody uses.
  const stops: { name: string; time: string | null; riders: number }[] = [];
  for (const stop of run.stops) {
    if (stop.kind === 'stop' && !stops.some((item) => samePlace(item.name, stop.name))) stops.push({ name: stop.name, time: stop.time, riders: run.riders.filter((rider) => !rider.off && samePlace(rider.stop, stop.name)).length });
  }
  const used = new Set(picks.map((pick) => pick.vanId));
  const choose = (key: string, patch: Partial<Pick>) => onEdit((list) => list.map((pick) => (pick.key === key ? { ...pick, ...patch } : pick)));

  return (
    <article aria-label={run.name} className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-white">{run.name}</h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            {start && <span className="ee-mono">{formatTime12(start)}</span>} · {run.stops.filter((stop) => stop.kind === 'campus').map((stop) => stop.name).join(', ')}
          </p>
        </div>
        {need > seats ? <Pill tone="bad">{need - seats} seat{need - seats === 1 ? '' : 's'} short</Pill> : <Pill tone={need ? 'good' : 'muted'}>{need ? `${need} of ${seats} seats` : 'No riders'}</Pill>}
      </div>

      <ul aria-label={`Vans on ${run.name}`} className="mt-3 grid gap-2">
        {picks.map((pick) => {
          const mine = run.riders.filter((rider) => pick.tripId && rider.tripId === pick.tripId && expected([rider]) > 0);
          const seating = seatingCount(mine);
          const name = day.vans.find((van) => van.id === pick.vanId)?.number ?? 'Van';
          return (
            <li key={pick.key} className="flex flex-wrap items-center gap-2 rounded-xl bg-zinc-950/60 p-2">
              {pick.locked || !canEdit ? (
                <p className="min-w-0 flex-1 px-1.5 py-2 text-sm text-zinc-200">
                  <Icon name="bus" size={15} className="mr-1.5 inline text-yellow-300" />
                  {name} · {day.drivers.find((driver) => driver.id === pick.driverId)?.name ?? 'Driver not set'}
                </p>
              ) : (
                <>
                  <select
                    aria-label={`Van on ${run.name}`}
                    value={pick.vanId}
                    onChange={(event) => {
                      const next = day.vans.find((van) => van.id === event.target.value);
                      const usual = day.drivers.find((driver) => driver.id === next?.usualDriverId && !driver.away);
                      choose(pick.key, { vanId: event.target.value, driverId: usual?.id ?? pick.driverId });
                    }}
                    className={`${input} min-w-0 flex-1 basis-36`}
                  >
                    <option value="">Choose a van…</option>
                    {day.vans.filter((van) => van.id === pick.vanId || !used.has(van.id)).map((van) => (
                      <option key={van.id} value={van.id} disabled={van.out && van.id !== pick.vanId}>
                        {van.number} · {van.seats} seats{van.out ? ' (in maintenance)' : ''}
                      </option>
                    ))}
                  </select>
                  <select aria-label={`Driver of ${name} on ${run.name}`} value={pick.driverId} onChange={(event) => choose(pick.key, { driverId: event.target.value })} className={`${input} min-w-0 flex-1 basis-36`}>
                    <option value="">Choose a driver…</option>
                    {day.drivers.map((driver) => (
                      <option key={driver.id} value={driver.id} disabled={driver.away && driver.id !== pick.driverId}>
                        {driver.name}
                        {driver.away ? ' (on leave)' : ''}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {pick.locked ? (
                <Pill tone="info">{day.trips.find((trip) => trip.id === pick.tripId)?.finishedAt ? 'Finished' : 'On the road'}</Pill>
              ) : pick.tripId ? (
                <span className="ee-mono px-1 text-xs text-zinc-400" title="Riders in this van">{mine.length}/{seatsOf(pick.vanId)}</span>
              ) : (
                <Pill tone="warn">Not published</Pill>
              )}
              {canEdit && !pick.locked && (
                <button type="button" aria-label={`Take ${name} off ${run.name}`} onClick={() => onEdit((list) => list.filter((item) => item.key !== pick.key))} className="grid h-10 w-10 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-red-300">
                  <Icon name="close" size={15} />
                </button>
              )}
              {seating && <p className="basis-full px-1.5 pb-0.5 text-xs text-zinc-300">{seating}</p>}
            </li>
          );
        })}
        {picks.length === 0 && <li className="rounded-xl border border-dashed border-zinc-700 px-3 py-3 text-xs text-zinc-400">{need ? 'No van yet, and none is free to suggest.' : 'No van needed: nobody has picked this run.'}</li>}
      </ul>
      {canEdit && (
        <button type="button" aria-label={`Add a van to ${run.name}`} onClick={() => onEdit((list) => [...list, { key: `${run.id}:new:${list.length}:${Date.now()}`, runId: run.id, vanId: '', driverId: '', tripId: null, locked: false }])} className={`${ghostBtn} mt-2`}>
          <Icon name="plus" size={14} /> Add a van
        </button>
      )}

      {runSeating && <p className="mt-3 text-xs text-zinc-300">Riding: {runSeating}</p>}
      <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
        {stops.map((stop) => (
          <span key={stop.name} className={stop.riders ? 'text-zinc-200' : 'text-zinc-500'}>
            {stop.name} <b className="ee-mono font-semibold">{stop.riders}</b>
          </span>
        ))}
      </p>
      {run.riders.length > 0 && <RiderList run={run} day={day} picks={picks.filter((pick) => pick.vanId)} places={places} canEdit={canEdit} onPlace={onPlace} />}
    </article>
  );
}

const STATUS: Record<string, string> = { told: 'Not coming', boarded: 'On the van', missed: 'Missed it' };

function RiderList({ run, day, picks, places, canEdit, onPlace }: { run: RunOfDay; day: RunDay; picks: Pick[]; places: Record<string, string>; canEdit: boolean; onPlace: (studentId: string, vanId: string) => void }) {
  const numberOf = (vanId: string | null | undefined) => day.vans.find((van) => van.id === vanId)?.number;
  const vanOf = (rider: DayRider) => places[legKey(rider.id, run.leg)] ?? day.trips.find((trip) => trip.id === rider.tripId)?.vanId ?? '';
  return (
    <details className="mt-3 border-t border-zinc-800 pt-2">
      <summary className="flex min-h-10 cursor-pointer items-center text-xs font-semibold text-yellow-200">Riders ({run.riders.length})</summary>
      <ul className="divide-y divide-zinc-800">
        {run.riders.map((rider) => (
          <li key={rider.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className={rider.off ? 'text-zinc-500 line-through' : 'text-zinc-200'}>
              {rider.name}
              {genderWord(rider.gender) && <span className="ml-2 text-xs text-zinc-400">{genderWord(rider.gender)}</span>}
              <span className="block text-xs text-zinc-500">
                {rider.stop}
                {rider.time && ` · ${formatTime12(rider.time)}`}
              </span>
            </span>
            {rider.off ? (
              <Pill tone="muted">Not riding</Pill>
            ) : STATUS[rider.status] ? (
              <Pill tone={rider.status === 'boarded' ? 'good' : 'muted'}>{rider.walkOn ? 'Walk-on' : STATUS[rider.status]}</Pill>
            ) : canEdit && picks.length > 1 ? (
              <select aria-label={`Van for ${rider.name}`} value={picks.some((pick) => pick.vanId === vanOf(rider)) ? vanOf(rider) : ''} onChange={(event) => onPlace(rider.id, event.target.value)} className={`${input} !w-36`}>
                <option value="" disabled>Any van</option>
                {picks.map((pick) => (
                  <option key={pick.key} value={pick.vanId}>{numberOf(pick.vanId) ?? 'Van'}</option>
                ))}
              </select>
            ) : rider.tripId ? (
              <span className="ee-mono text-xs text-zinc-400">{numberOf(vanOf(rider)) ?? 'Van'}</span>
            ) : (
              <Pill tone="warn">No van yet</Pill>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Riders booked for the day without a run that can take them, and extra-day requests. */
function NeedARun({ day, canEdit, busy, onAssign }: { day: RunDay; canEdit: boolean; busy: boolean; onAssign: (list: { studentId: string; morning: string | null; evening: string | null; extraId: string | null }[]) => void }) {
  const [choice, setChoice] = useState<Record<string, string>>(() => Object.fromEntries(day.loose.flatMap((rider) => rider.legs.map((leg) => [legKey(rider.studentId, leg.leg), leg.suggested ?? '']))));
  const runName = (id: string) => day.runs.find((run) => run.id === id)?.name ?? 'Run';
  const why = (rider: LooseRider, leg: LooseRider['legs'][number]) => (rider.extra ? 'Choose both ways' : leg.was ? `Was on ${leg.was}` : leg.time ? `Asked for ${formatTime12(leg.time)}` : '');
  const ready = day.loose
    .map((rider) => ({ studentId: rider.studentId, morning: choice[legKey(rider.studentId, 'morning')] || null, evening: choice[legKey(rider.studentId, 'evening')] || null, extraId: rider.extra?.id ?? null }))
    // A new day needs both ways; a booked one may be fixed one way at a time.
    .filter((rider) => (rider.extraId ? rider.morning && rider.evening : rider.morning || rider.evening));

  return (
    <Panel
      id="need-run-title"
      title={`${people(day.loose.length)} need${day.loose.length === 1 ? 's' : ''} a run`}
      hint="They chose an older time, their run has changed, or they asked for an extra day. The nearest run is filled in. This changes this day only."
      action={
        canEdit && (
          <button type="button" onClick={() => onAssign(ready)} disabled={busy || ready.length === 0} aria-busy={busy} data-loading={busy ? 'true' : undefined} className="ee-btn ee-btn-secondary">
            Put {people(ready.length)} on {ready.length === 1 ? 'this run' : 'these runs'}
          </button>
        )
      }
    >
      <ul className="grid gap-2">
        {day.loose.map((rider) => (
          <li key={rider.studentId} className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                {rider.name} {rider.extra && <Pill tone="info">Extra day</Pill>}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">{rider.stop} · {rider.campus}</p>
              {rider.extra?.note && <p className="mt-1 text-xs text-zinc-300">“{rider.extra.note}”</p>}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {rider.legs.map((leg) => (
                <label key={leg.leg} className="text-xs text-zinc-400">
                  {LEG_WORD[leg.leg]} <span className="text-zinc-500">{why(rider, leg)}</span>
                  {leg.options.length ? (
                    <select aria-label={`${LEG_WORD[leg.leg]} run for ${rider.name}`} disabled={!canEdit} value={choice[legKey(rider.studentId, leg.leg)] ?? ''} onChange={(event) => setChoice((current) => ({ ...current, [legKey(rider.studentId, leg.leg)]: event.target.value }))} className={`${input} mt-1`}>
                      <option value="">Not now</option>
                      {leg.options.map((option) => (
                        <option key={option.runId} value={option.runId}>
                          {runName(option.runId)} · {formatTime12(option.time)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="mt-1 block text-amber-200">No run serves their stop this day. Add the stop in Setup › Older tools › Runs.</span>
                  )}
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
