'use client';

import TimeSelect from '@/components/time-select';
import { inputClass } from '@/components/student/ui';
import { onWeekday, openReturnTimes, pickupOpen, returnOpen, type Cutoffs } from '@/lib/schedule-cutoffs';
import { formatTime, type PickupPoint } from '@/lib/dashboard/student';
import type { TimeOption } from '@/lib/time-options';
import { hhmm, runOptions, type RunOption } from '@/lib/runs/timetable';
import { fitPlan, type BookedRide, type DayPlan, type RideLists } from '@/lib/student/bookings';
import { weekdayOf } from '@/lib/date/pakistan';
import { shownStop } from '@/lib/stops';

const selectClass = `${inputClass} min-h-11 rounded-xl px-3 text-[15px]`;

/**
 * Stop, pickup and return for one day, from the office's runs (or its plain
 * list of times where no run goes). `live` is a real date: choices that have
 * closed for it are left out. Without it, the day stands for every such weekday.
 */
export default function RideTimes({
  id,
  date,
  plan,
  onChange,
  pickupPoints,
  lists,
  live = null,
}: {
  id: string;
  date: string;
  plan: DayPlan;
  onChange: (plan: DayPlan) => void;
  pickupPoints: PickupPoint[];
  lists: RideLists;
  live?: { now: string; cutoffs: Cutoffs; saved: BookedRide | null } | null;
}) {
  const saved = live?.saved ?? null;
  const canPickup = !live || pickupOpen(date, live.now, live.cutoffs);
  const canReturn = !live || returnOpen(date, live.now, live.cutoffs, saved?.departure_time);
  const arrivals = onWeekday(lists.times.arrival, date);
  const departures = onWeekday(lists.times.departure, date);
  const returns = live ? openReturnTimes(departures, date, live.now, live.cutoffs) : departures;
  const morningRuns = runOptions(lists.runs, 'morning', date, plan.stop, lists.campusId);
  const returnRuns = runOptions(lists.runs, 'evening', date, plan.stop, lists.campusId);
  const openReturnRuns = live ? returnRuns.filter((option) => option.run.id === saved?.evening_run_id || returnOpen(date, live.now, live.cutoffs, null, option.time)) : returnRuns;

  // With a timetable, a day it leaves out has no van: nothing to choose.
  const noVan = (options: TimeOption[], found: RunOption[], current: string) => lists.runs.length > 0 && !found.length && !options.length && !current;
  const closedLine = (text: string) => <p className="col-span-2 rounded-xl bg-white/[0.04] px-3.5 py-3 text-[14px] leading-5 text-zinc-300">{text}</p>;

  return (
    <div className="grid grid-cols-2 gap-2.5">
      {canPickup ? (
        <label className="col-span-2 text-[13px] font-semibold text-[var(--st-muted)]">
          Stop
          <select value={plan.stop} onChange={(event) => onChange(fitPlan({ ...plan, stop: event.target.value }, date, lists))} className={`${selectClass} mt-1`}>
            <option value="">Choose…</option>
            {pickupPoints.filter((point) => shownStop(point) || point.id === plan.stop).map((point) => (
              <option key={point.id} value={point.id}>
                {point.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="col-span-2 text-[13px] text-[var(--st-muted)]">Pickup has closed for this day. You can still change the return.</p>
      )}
      {canPickup && plan.stop && noVan(arrivals, morningRuns, plan.pickup) && closedLine(`No morning van from this stop on ${weekdayOf(date)}s yet. Ask the office if you need one.`)}
      {canReturn && plan.stop && noVan(departures, returnRuns, plan.dropoff) && closedLine(`No return van to this stop on ${weekdayOf(date)}s yet.`)}
      {canPickup && !noVan(arrivals, morningRuns, plan.pickup) &&
        (morningRuns.length > 0 ? (
          <RunSelect leg="morning" options={morningRuns} campusId={lists.campusId} value={plan.pickupRun} plain={!plan.pickupRun && plan.pickup ? plan.pickup : null} onChange={(run, time) => onChange({ ...plan, pickupRun: run, pickup: time })} />
        ) : (
          <label className="text-[13px] font-semibold text-[var(--st-muted)]">
            Pickup
            <TimeSelect id={`pickup-${id}`} value={plan.pickup} onChange={(value) => onChange({ ...plan, pickup: value, pickupRun: '' })} options={withCurrent(arrivals, lists.times.arrival, saved?.arrival_time)} placeholder="Time…" className={`${selectClass} mt-1`} />
          </label>
        ))}
      {canReturn && noVan(departures, returnRuns, plan.dropoff) ? null : canReturn && returnRuns.length > 0 ? (
        <RunSelect leg="evening" options={openReturnRuns} campusId={lists.campusId} value={plan.returnRun} plain={!plan.returnRun && plan.dropoff ? plan.dropoff : null} onChange={(run, time) => onChange({ ...plan, returnRun: run, dropoff: time })} />
      ) : (
        <label className={`text-[13px] font-semibold text-[var(--st-muted)] ${canPickup && morningRuns.length === 0 ? '' : 'col-span-2'}`}>
          Return
          {canReturn ? (
            <TimeSelect id={`return-${id}`} value={plan.dropoff} onChange={(value) => onChange({ ...plan, dropoff: value, returnRun: '' })} options={withCurrent(returns, lists.times.departure, saved?.departure_time)} placeholder="Time…" className={`${selectClass} mt-1`} />
          ) : (
            <span className="mt-1 block text-sm tabular-nums text-zinc-200">{formatTime(plan.dropoff)} (closed)</span>
          )}
        </label>
      )}
    </div>
  );
}

/**
 * One ride's runs, with this rider's own time on each. Morning runs also say
 * when they reach the campus, to match the day's first class.
 */
function RunSelect({ leg, options, campusId, value, plain, onChange }: { leg: 'morning' | 'evening'; options: RunOption[]; campusId: string | null; value: string; /** A time booked before runs: it stays until the rider picks a run. */ plain: string | null; onChange: (run: string, time: string) => void }) {
  const morning = leg === 'morning';
  const chosen = options.find((option) => option.run.id === value);
  const reaches = (option: RunOption) => (morning ? hhmm(option.run.stops.find((stop) => stop.kind === 'campus' && stop.placeId === campusId)?.time) : null);
  return (
    <label className="col-span-2 text-[13px] font-semibold text-[var(--st-muted)]">
      {morning ? 'Pickup' : 'Return'}
      <select
        value={chosen ? value : !value && plain ? 'plain' : ''}
        onChange={(event) => {
          const option = options.find((item) => item.run.id === event.target.value);
          onChange(option?.run.id ?? '', option?.time ?? (event.target.value === 'plain' ? (plain ?? '') : ''));
        }}
        className={`${selectClass} mt-1`}
      >
        <option value="">{options.length ? 'Choose a time…' : 'All times have closed'}</option>
        {plain && <option value="plain">{formatTime(plain)} · your time now</option>}
        {options.map((option) => (
          <option key={option.run.id} value={option.run.id}>
            {formatTime(option.time)} · {reaches(option) ? `campus ${formatTime(reaches(option)!)} · ` : ''}
            {option.run.name}
          </option>
        ))}
      </select>
      {chosen && <span className="mt-1.5 block font-medium">{morning ? `Be at your stop by ${formatTime(chosen.time)}.${reaches(chosen) ? ` Reaches your campus about ${formatTime(reaches(chosen)!)}.` : ''}` : `Be at the campus gate by ${formatTime(chosen.time)}.`}</span>}
    </label>
  );
}

/** Keep the student's current time in the list even after it has closed, so the select shows it. */
function withCurrent(open: TimeOption[], all: TimeOption[], current: string | undefined) {
  if (!current || open.some((option) => option.time_value.slice(0, 5) === current)) return open;
  const option = all.find((item) => item.time_value.slice(0, 5) === current);
  return option ? [option, ...open] : open;
}
