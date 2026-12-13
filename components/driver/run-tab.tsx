'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/ui/icons';
import { BigButton, Label, MapsLink, StatusPill } from '@/components/driver/kit';
import { buzz } from '@/lib/driver/daylight';
import { paddedTime } from '@/lib/dashboard/student';
import { getPakistanTime } from '@/lib/date/pakistan';
import { arrivedAt, boardedCount, currentStep, firstName, getOffAt, headcount, mapsHref, ridersAt, ridingCount, stopList, stopProgress, telHref, waitEnds, type Place, type Shift, type ShiftRider } from '@/lib/driver/trip-flow';

/** Whether the riders at a stop were told "the van is here", and how many. */
export type ToldState = 'sending' | number;
type Mark = 'boarded' | 'missed' | 'told' | 'booked';

export type RunActions = {
  onArrive: (place: Place) => void;
  onMark: (riders: ShiftRider[], status: Mark) => void;
  onDrop: (riders: ShiftRider[], place: Place) => void;
  /** Reached a campus (morning) or left a gate (return). */
  onPass: (place: Place, last: boolean) => void;
  onFinish: () => void;
  onChoose: (key: string) => void;
  onWalkOn: (place: Place) => void;
  onPast: () => void;
};

/** Tab 2: one stop at a time, with everyone waiting there. */
export default function RunTab({ shift, date, chosen, waitMinutes, told, actions }: { shift: Shift; date: string; chosen: string | null; waitMinutes: number; told: Record<string, ToldState>; actions: RunActions }) {
  const step = currentStep(shift, chosen);
  const walkOns = shift.source === 'run';

  if (step.phase === 'stop' || step.phase === 'gate') {
    const { place } = step;
    return (
      <div className="flex flex-1 flex-col gap-6">
        {step.phase === 'gate' && <PhaseBar text="1 · Campus gate boarding" done={boardedCount(shift)} of={ridingCount(shift)} />}
        <PickupCard key={place.key} shift={shift} place={place} gate={step.phase === 'gate'} date={date} waitMinutes={waitMinutes} told={told[`${shift.id}:${place.key}`]} walkOns={walkOns} actions={actions} last={step.phase === 'gate' && step.last} />
        <Queue shift={shift} current={place} onChoose={actions.onChoose} />
      </div>
    );
  }

  if (step.phase === 'campus') {
    const riders = ridersAt(shift, step.place).filter((rider) => rider.status === 'boarded').length;
    return (
      <section key={step.place.key} aria-label="Current stop" className="d-rise rounded-2xl border-[3px] border-[var(--d-gold)] bg-[var(--d-card)] p-4">
        <div className="flex items-start justify-between gap-3">
          <span className="rounded-lg bg-[var(--d-gold)] px-3 py-1.5 text-[15px] font-extrabold text-[#06080c]">CAMPUS</span>
          <MapsLink href={mapsHref(step.place)} place={step.place.name} />
        </div>
        <h1 className="mt-3 text-[27px] font-extrabold leading-tight">Drive to {step.place.name}</h1>
        <p className="mb-5 mt-1.5 text-[18px] text-[var(--d-muted)]">
          {riders} student{riders === 1 ? '' : 's'} getting off
          {!step.last && ' · then the next campus'}
        </p>
        <BigButton tone="good" onClick={() => (step.last ? actions.onFinish() : actions.onPass(step.place, false))}>
          <Icon name="check" size={25} strokeWidth={2.8} /> WE ARRIVED
        </BigButton>
      </section>
    );
  }

  if (step.phase === 'drop') {
    const riders = getOffAt(shift, step.place);
    const stops = stopList(shift);
    const done = shift.riders.filter((rider) => rider.droppedAt).length;
    return (
      <div className="flex flex-1 flex-col gap-4">
        <section aria-label="Campus gate boarding" className="rounded-2xl border-2 border-[var(--d-good)] bg-[var(--d-good-soft)] p-3.5">
          <p className="flex items-center gap-2 text-[17px] font-bold text-[var(--d-good-text)]">
            <Icon name="check" size={20} strokeWidth={2.6} className="shrink-0" /> Campus gate boarding: {boardedCount(shift)}/{ridingCount(shift)} on the van
          </p>
          <div className="mt-2.5 flex gap-2.5">
            {walkOns && <SmallButton icon="plus" onClick={() => actions.onWalkOn(step.place)}>Walk-on</SmallButton>}
            <SmallButton onClick={actions.onPast}>Edit gate</SmallButton>
          </div>
        </section>
        <PhaseBar text="2 · Drop-offs" done={done} of={boardedCount(shift)} />
        <section key={step.place.key} aria-label="Current stop" className="d-rise d-edge rounded-2xl border-[3px] border-[var(--d-gold)] bg-[var(--d-card)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-block rounded-lg border-2 border-[var(--d-gold)] bg-[var(--d-gold)] px-2.5 py-1 text-[15px] font-extrabold text-[#06080c]">DROP STOP {stops.findIndex((item) => item.place.key === step.place.key) + 1}</span>
              <p className="mt-2.5 text-[21px] font-bold leading-snug">{step.place.name}</p>
            </div>
            <MapsLink href={mapsHref(step.place)} place={step.place.name} />
          </div>
          <h1 className="mt-3 text-[25px] font-extrabold leading-tight">
            {riders.length} student{riders.length === 1 ? '' : 's'} getting off here
          </h1>
          <ul aria-label="Getting off here" className="mb-4 mt-3 flex flex-wrap gap-2">
            {riders.map((rider) => (
              <li key={rider.id}>
                <button type="button" onClick={() => actions.onDrop([rider], step.place)} aria-label={`${rider.name} got off`} className="d-press d-edge flex min-h-12 items-center gap-2 rounded-xl border-2 border-[var(--d-line)] px-3 text-[16px] font-semibold">
                  <Icon name="user" size={18} /> {rider.name}
                </button>
              </li>
            ))}
          </ul>
          <BigButton
            tone="good"
            onClick={() => {
              buzz([40, 60, 40]);
              actions.onDrop(riders, step.place);
            }}
          >
            <Icon name="check" size={25} strokeWidth={2.8} className="shrink-0" />
            <span className="min-w-0 uppercase [overflow-wrap:anywhere]">Dropped {riders.length === 1 ? firstName(riders[0].name) : `all ${riders.length}`} at {step.place.name.split(',')[0]}</span>
          </BigButton>
        </section>
        <Queue shift={shift} current={step.place} onChoose={actions.onChoose} />
      </div>
    );
  }

  // Everyone is dealt with (or nobody came).
  const morning = shift.leg === 'morning';
  return (
    <section className="d-rise flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
      <span className="d-pop grid h-24 w-24 place-items-center rounded-full border-[3px] border-[var(--d-gold)] bg-[var(--d-gold-soft)] text-[var(--d-gold-text)]">
        <Icon name={morning ? 'flag' : 'home'} size={46} />
      </span>
      <h1 className="text-[27px] font-extrabold leading-tight">{boardedCount(shift) === 0 ? 'Nobody on board' : morning ? 'Everyone is at campus' : 'Everyone dropped off'}</h1>
      <div className="mt-3 w-full">
        <BigButton onClick={actions.onFinish}>FINISH THIS SHIFT</BigButton>
      </div>
    </section>
  );
}

/** A stop or gate: who is waiting, the timer, and a tick for each person. */
function PickupCard({ shift, place, gate, last, date, waitMinutes, told, walkOns, actions }: { shift: Shift; place: Place; gate: boolean; last: boolean; date: string; waitMinutes: number; told: ToldState | undefined; walkOns: boolean; actions: RunActions }) {
  const riders = ridersAt(shift, place);
  const order = { booked: 0, boarded: 0, missed: 0, told: 0, skipped: 1 } as const;
  const list = [...riders].sort((a, b) => order[a.status] - order[b.status]);
  const open = riders.filter((rider) => rider.status === 'booked');
  const confirmed = open.filter((rider) => rider.confirmed);
  const arrived = arrivedAt(shift, place);
  const ends = waitEnds(arrived, place.time, date, waitMinutes);
  const left = useTimeLeft(ends);
  const over = left === 0;
  const times = new Set(riders.map((rider) => rider.time));
  const { index } = stopProgress(shift, place);

  return (
    <section aria-label="Current stop" className="d-rise rounded-2xl border-[3px] border-[var(--d-gold)] bg-[var(--d-card)]">
      <header className="rounded-t-[13px] bg-[var(--d-raised)] p-3.5">
        <div className="flex items-center gap-3">
          <span className="shrink-0 rounded-lg bg-[var(--d-gold)] px-2.5 py-2 text-[15px] font-extrabold leading-none text-[#06080c]">{gate ? 'GATE' : `STOP ${index}`}</span>
          <p className="ee-mono min-w-0 flex-1 text-[18px] font-semibold text-[var(--d-muted)]">{place.time && paddedTime(place.time)}</p>
          <MapsLink href={mapsHref(place)} place={place.name} />
        </div>
        <h1 className="mt-2.5 text-[23px] font-extrabold leading-tight [overflow-wrap:anywhere]">{place.name}</h1>
      </header>

      <div className="grid gap-2.5 border-t-2 border-[var(--d-line)] p-3.5">
        {left === null ? (
          <button
            type="button"
            onClick={() => {
              buzz();
              actions.onArrive(place);
            }}
            className="d-press d-edge flex min-h-[60px] items-center justify-center gap-2.5 rounded-xl border-2 border-[var(--d-gold)] bg-[var(--d-gold-soft)] px-3 text-[19px] font-extrabold text-[var(--d-gold-text)]"
          >
            <Icon name="pin" size={24} /> Arrived at {gate ? 'gate' : 'stop'}
          </button>
        ) : (
          <p role="timer" aria-live="off" className={`flex min-h-12 items-center justify-center gap-2 rounded-full border-2 px-4 text-[16px] font-bold ${over ? 'border-[var(--d-bad-line)] bg-[var(--d-bad-soft)] text-[var(--d-bad-text)]' : 'border-[var(--d-gold)] bg-[var(--d-gold-soft)] text-[var(--d-gold-text)]'}`}>
            <Icon name="timer" size={20} className="shrink-0" />
            <span>
              {over ? 'Wait is over' : left > 600 && ends ? <>You are early. Wait until <span className="whitespace-nowrap">{paddedTime(getPakistanTime(new Date(ends)))}</span></> : <>Waiting <span className="ee-mono">{clock(left)}</span></>}
              {told === 'sending' ? ' · telling riders…' : told ? ` · ${told} told` : ''}
            </span>
            {typeof told === 'number' && told > 0 && <Icon name="check" size={17} strokeWidth={2.6} className="shrink-0" />}
          </p>
        )}
        {confirmed.length > 1 && (
          <button
            type="button"
            onClick={() => {
              buzz([40, 60, 40]);
              actions.onMark(confirmed, 'boarded');
            }}
            className="d-press d-edge flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-[var(--d-good)] px-3 text-[17px] font-extrabold text-[var(--d-good-ink)]"
          >
            <Icon name="check-circle" size={22} strokeWidth={2.2} /> Board all {confirmed.length} confirmed
          </button>
        )}
      </div>

      <ul aria-label={gate ? 'Riders at this gate' : 'Riders at this stop'}>
        {list.map((rider) => (
          <RiderRow key={rider.id} rider={rider} noUnlocked={over} time={times.size > 1 ? rider.time : null} onMark={(status) => actions.onMark([rider], status)} />
        ))}
      </ul>

      {walkOns && (
        <div className="border-t-2 border-[var(--d-line)] p-3.5">
          <button type="button" onClick={() => actions.onWalkOn(place)} className="d-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--d-muted)]/60 px-3 text-[17px] font-bold">
            <Icon name="plus" size={20} /> Add walk-on student
          </button>
        </div>
      )}

      {gate && (
        <div className="border-t-2 border-[var(--d-line)] p-3.5">
          <BigButton
            disabled={open.length > 0 && !over}
            onClick={() => {
              buzz([40, 60, 40]);
              if (open.length) actions.onMark(open, 'missed');
              actions.onPass(place, last);
            }}
          >
            {open.length > 0 && over ? `DEPART · ${open.length} NOT HERE` : 'DEPART CAMPUS GATE'} <Icon name="arrow-right" size={24} strokeWidth={2.4} />
          </BigButton>
          {open.length > 0 && !over && <p className="mt-2 text-center text-[15px] text-[var(--d-muted)]">{open.length} still to tick. You can leave when the wait is over.</p>}
        </div>
      )}
    </section>
  );
}

function RiderRow({ rider, noUnlocked, time, onMark }: { rider: ShiftRider; noUnlocked: boolean; time: string | null; onMark: (status: Mark) => void }) {
  const tel = telHref(rider.phone);
  const name = firstName(rider.name);
  const gone = rider.status === 'skipped';
  const button = 'd-press d-edge flex min-h-[50px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-[16px] font-bold';
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t-2 border-[var(--d-line)]/70 px-3.5 py-3 min-[460px]:flex-nowrap">
      <div className={`min-w-0 flex-1 ${rider.status === 'booked' ? 'flex basis-full flex-wrap items-center justify-between gap-x-2 gap-y-1 min-[460px]:block min-[460px]:basis-0' : ''}`}>
        <p className={`text-[18px] font-bold leading-tight [overflow-wrap:anywhere] ${gone ? 'text-[var(--d-muted)] line-through' : ''}`}>{rider.name}</p>
        <p className="flex flex-wrap items-center gap-1.5 [&:not(:first-child)]:mt-0.5">
          {gone ? (
            <span className="text-[14.5px] text-[var(--d-muted)]">Skipped today · not coming</span>
          ) : rider.walkOn ? (
            <StatusPill tone="quiet" className="!min-h-6 !text-[13.5px]">Walk-on</StatusPill>
          ) : rider.confirmed ? (
            <StatusPill tone="good" icon="check" className="!min-h-6 !text-[13.5px]">Confirmed</StatusPill>
          ) : (
            <StatusPill tone="warn" className="!min-h-6 !text-[13.5px]">Unconfirmed ?</StatusPill>
          )}
          {time && !gone && <span className="ee-mono text-[14px] text-[var(--d-muted)]">{paddedTime(time)}</span>}
        </p>
      </div>
      {rider.status === 'booked' && (
        <div className="flex w-full gap-2.5 min-[460px]:w-auto">
          {tel && (
            <a href={tel} aria-label={`Call ${rider.name}`} className={`${button} w-[58px] border-2 border-[var(--d-line)] !px-0`}>
              <Icon name="phone" size={20} />
            </a>
          )}
          <button
            type="button"
            aria-label={`Board ${rider.name}`}
            onClick={() => {
              buzz([40, 60, 40]);
              onMark('boarded');
            }}
            className={`${button} flex-1 bg-[var(--d-good)] !px-5 text-[var(--d-good-ink)]`}
          >
            <Icon name="check" size={18} strokeWidth={2.8} /> Board
          </button>
          <button
            type="button"
            aria-label={noUnlocked ? `${rider.name} is not here` : `${rider.name} told me they are not coming`}
            onClick={() => {
              buzz();
              onMark(noUnlocked ? 'missed' : 'told');
            }}
            className={`${button} w-[92px] border-2 !px-1 leading-none ${noUnlocked ? 'border-[var(--d-bad-line)] bg-[var(--d-bad-soft)] text-[var(--d-bad-text)]' : 'border-[var(--d-line)] !text-[15px] text-[var(--d-muted)]'}`}
          >
            {noUnlocked ? (
              <>
                <Icon name="close" size={17} strokeWidth={2.6} /> No
              </>
            ) : (
              'Told me'
            )}
          </button>
        </div>
      )}
      {(rider.status === 'boarded' || rider.status === 'missed' || rider.status === 'told') && (
        <button
          type="button"
          disabled={rider.walkOn}
          aria-label={rider.walkOn ? `${rider.name} boarded` : `Undo ${name}: ${DONE_TEXT[rider.status]}`}
          onClick={() => onMark('booked')}
          className={`${button} border-2 ${rider.status === 'boarded' ? 'border-[var(--d-good)] bg-[var(--d-good-soft)] text-[var(--d-good-text)]' : 'border-[var(--d-bad-line)]/60 text-[var(--d-bad-text)]'}`}
        >
          <Icon name={rider.status === 'boarded' ? 'check' : 'close'} size={18} strokeWidth={2.6} /> {DONE_TEXT[rider.status]}
        </button>
      )}
    </li>
  );
}
const DONE_TEXT = { boarded: 'Boarded', missed: 'Not here', told: 'Told me' } as const;

/** The stops still ahead. Ones nobody uses today say so, loudly. */
function Queue({ shift, current, onChoose }: { shift: Shift; current: Place; onChoose: (key: string) => void }) {
  const dropping = shift.leg === 'evening';
  const atGate = current.kind === 'campus';
  const stops = stopList(shift);
  const here = stops.findIndex((item) => item.place.key === current.key);
  const ahead = stops
    .map((item, index) => {
      const people = ridersAt(shift, item.place);
      const waiting = dropping && !atGate ? getOffAt(shift, item.place).length : dropping ? item.people : people.filter((rider) => rider.status === 'booked').length;
      const sure = people.filter((rider) => rider.status === 'booked' && rider.confirmed).length;
      return { ...item, n: index + 1, waiting, sure, empty: headcount(shift, item.place) === 0, index };
    })
    .filter((item) => item.index !== here && (item.waiting > 0 || (item.empty && item.index > here)));
  if (!ahead.length) return null;
  const word = dropping ? 'DROP STOP' : 'STOP';
  return (
    <section aria-labelledby="queue-title" className="mt-1">
      <Label id="queue-title">{dropping ? 'Upcoming drop-off stops' : 'Upcoming stops'}</Label>
      <ul className="grid gap-3">
        {ahead.map((item) =>
          item.empty ? (
            <li key={item.place.key} className="rounded-2xl border-2 border-dashed border-[var(--d-line)] px-4 py-3.5 text-[var(--d-muted)]">
              <p className="text-[17px] font-semibold leading-snug">
                {word} {item.n} · {item.place.name}
              </p>
              <p className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-lg border-2 border-[var(--d-gold)]/40 px-2.5 text-[15px] font-extrabold text-[var(--d-gold-text)]">
                {dropping ? '0 GETTING OFF · DRIVE PAST' : '0 RIDING TODAY · DO NOT STOP'} <Icon name="skip" size={18} strokeWidth={2} />
              </p>
            </li>
          ) : (
            <li key={item.place.key}>
              <button type="button" disabled={atGate} onClick={() => onChoose(item.place.key)} className="d-press d-card flex w-full items-center gap-3 rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] px-4 py-3.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-bold leading-snug">
                    {word} {item.n} · {item.place.name}
                    {item.place.time && !dropping && <span className="ee-mono whitespace-nowrap font-semibold text-[var(--d-muted)]"> {paddedTime(item.place.time)}</span>}
                  </span>
                  <span className={`mt-1 block text-[16px] font-semibold ${dropping ? '' : 'text-[var(--d-good-text)]'}`}>{dropping ? `${item.waiting} getting off` : `${item.waiting} riding (${item.sure} confirmed)`}</span>
                </span>
                {!atGate && (
                  <span className="flex shrink-0 items-center gap-1 text-[14px] font-semibold text-[var(--d-muted)]">
                    Go first <Icon name="arrow-right" size={18} />
                  </span>
                )}
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function PhaseBar({ text, done, of }: { text: string; done: number; of: number }) {
  return (
    <div className="d-edge overflow-hidden rounded-xl border-2 border-[var(--d-gold)] bg-[var(--d-gold-soft)]">
      <p className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[17px] font-extrabold text-[var(--d-gold-text)]">
        {text}
        <span className="ee-mono font-semibold">
          {done}/{of}
        </span>
      </p>
      <div role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={of} aria-valuenow={done} className="h-2 bg-[var(--d-line)]">
        <div className="d-bar h-full bg-[var(--d-gold)]" style={{ width: `${(done / Math.max(of, 1)) * 100}%` }} />
      </div>
    </div>
  );
}

function SmallButton({ icon, onClick, children }: { icon?: 'plus'; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="d-press d-edge flex min-h-12 items-center gap-1.5 rounded-xl border-2 border-[var(--d-line)] bg-[var(--d-card)] px-4 text-[16px] font-bold">
      {icon && <Icon name={icon} size={18} />} {children}
    </button>
  );
}

const two = (value: number) => String(value).padStart(2, '0');
const clock = (seconds: number) => `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;

/** Seconds until `end`: null before the van arrives, 0 once it's over. */
function useTimeLeft(end: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (end === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [end]);
  return end === null ? null : Math.max(0, Math.ceil((end - now) / 1000));
}
