'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { CardHead, Glyph, GhostButton, inputClass, PrimaryButton, Sheet } from '@/components/student/ui';
import SwipeConfirm from '@/components/student/swipe-confirm';
import type { VanLive } from '@/components/student/use-van-live';
import { distanceKm, etaMinutes, freshness } from '@/lib/live-van';
import { projectTrail } from '@/lib/student/trail-map';
import { PROBLEM_LABELS, type TripLeg } from '@/lib/ops/trip-messages';
import { RIDE_ISSUES, STAGE_TEXT, clockMinutes, clockText, initials, pakistanMinutes, pickupCountdown, stopWait, type LiveTrip, type RideIssue } from '@/lib/student/trip-live';

export type Banner = { tone: 'gold' | 'red' | 'blue'; icon: IconName; text: string; action: string; onAction: () => void };

export type TodayRide = {
  pickup: string | null;
  dropoff: string | null;
  stop: string | null;
  vehicle: string | null;
  driverName: string | null;
  driverPhone: string | null;
  seatConfirmed: boolean;
  /** The driver has already ticked this rider today (picked up or not coming). */
  marked: boolean;
  /** Raw pickup clock ("07:15:00") for the countdown. */
  pickupAt: string | null;
  /** When the driver tapped "I'm here" at this student's stop. */
  arrivedAt: string | null;
};

export type TripNote = {
  title: string;
  text: string;
  icon?: IconName;
  tone?: 'plain' | 'paused';
  /** `primary` makes it the screen's main button (the next step to take). */
  action?: { label: string; onClick: () => void; primary?: boolean };
  secondary?: { label: string; onClick?: () => void; href?: string };
};

export type Tomorrow = {
  /** e.g. "Pickup 7:15 AM", "Holiday: Quaid-e-Azam Day", "Seat paused". */
  text: string;
  /** Riding switch state; null when it can't be changed. */
  skip: { skipped: boolean; locked: boolean } | null;
  /** Set when tomorrow has no ride and one can still be added. */
  onPlan?: () => void;
};

const BANNER_TONE = {
  gold: 'border-yellow-300/25 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  red: 'border-red-300/25 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
  blue: 'border-sky-300/25 bg-[var(--st-info-soft)] text-[var(--st-info-text)]',
} as const;

const telHref = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('92')) return `tel:+${digits}`;
  if (digits.startsWith('0')) return `tel:+92${digits.slice(1)}`;
  return `tel:${phone}`;
};

export default function HomeTab({
  name,
  dateLabel,
  banner,
  ride,
  live,
  van = null,
  tripNote,
  onConfirmSeat,
  confirming,
  tomorrow,
  onToggleTomorrow,
  onChangeTime,
  canChangeTime,
  rating,
  slots,
  nextHoliday,
  onCantMakeIt,
  canCancelToday,
  cutoffLabel,
  onPlanDays,
  waitMinutes,
  belowTrip,
  side,
  record,
}: {
  name: string;
  dateLabel: string;
  banner: Banner | null;
  ride: TodayRide | null;
  live: LiveTrip | null;
  /** The van's shared position while the trip runs (mini map, minutes away). */
  van?: VanLive | null;
  /** Shown instead of the trip card when there's no ride today. */
  tripNote: TripNote | null;
  onConfirmSeat: () => void;
  confirming: boolean;
  tomorrow: Tomorrow;
  onToggleTomorrow: () => void;
  onChangeTime: () => void;
  canChangeTime: boolean;
  rating: { leg: TripLeg; onSubmit: (stars: number, issues: RideIssue[], note: string) => Promise<boolean> } | null;
  slots: ReactNode;
  nextHoliday: { date: string; reason: string } | null;
  /** "Can't make it?" (after the cutoff, or today before pickup); null to hide. */
  onCantMakeIt: (() => void) | null;
  /** Today's ride can still be called off (before the van reaches you). */
  canCancelToday: boolean;
  /** e.g. "9:00 PM": free skips for tomorrow close then. */
  cutoffLabel: string;
  /** Opens My week for pausing several days. */
  onPlanDays: () => void;
  waitMinutes: number;
  /** Cards under today's ride (live van, ride rules). */
  belowTrip?: ReactNode;
  /** Cards in the side column (driver, safety). */
  side?: ReactNode;
  /** The record card: last on phones, under today's ride on a wide screen. */
  record?: ReactNode;
}) {
  const [skipOpen, setSkipOpen] = useState(false);
  const tomorrowSkipped = Boolean(tomorrow.skip?.skipped);
  const skipChoices: { key: string; label: string; hint: string; onClick: () => void }[] = [
    ...(canCancelToday && onCantMakeIt ? [{ key: 'today', label: 'Today', hint: 'Tells the van · 2 free a month', onClick: onCantMakeIt }] : []),
    ...(tomorrow.skip && !tomorrow.skip.skipped
      ? tomorrow.skip.locked
        ? onCantMakeIt
          ? [{ key: 'tomorrow', label: 'Tomorrow', hint: 'After the cutoff · 2 free a month', onClick: onCantMakeIt }]
          : []
        : [{ key: 'tomorrow', label: 'Tomorrow', hint: `Free until ${cutoffLabel}`, onClick: onToggleTomorrow }]
      : []),
    { key: 'days', label: 'A few days or longer', hint: 'Pause your seat in My week', onClick: onPlanDays },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="st-rise flex items-end justify-between gap-3 lg:hidden">
          <div className="min-w-0">
            <p className="text-sm text-[var(--st-muted)]">{dateLabel}</p>
            <h1 className="truncate text-[28px] font-extrabold tracking-tight">Hi, {name}</h1>
          </div>
        </div>
        <div className="st-rise hidden lg:block">
          <p className="text-sm text-[var(--st-muted)]">{dateLabel}</p>
          <h1 className="text-3xl font-extrabold tracking-tight">Hi, {name}</h1>
        </div>

        {banner && (
          <button
            type="button"
            onClick={banner.onAction}
            className={`st-rise st-press flex min-h-14 w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left ${BANNER_TONE[banner.tone]}`}
          >
            <Icon name={banner.icon} size={20} className="shrink-0" />
            <span className="min-w-0 flex-1 text-[15px] font-semibold">{banner.text}</span>
            <span className="flex shrink-0 items-center gap-1 text-sm font-bold">
              {banner.action}
              <Glyph name="chevron" size={16} />
            </span>
          </button>
        )}

        {ride ? (
          <TripCard ride={ride} live={live} van={van} onConfirmSeat={onConfirmSeat} confirming={confirming} waitMinutes={waitMinutes} />
        ) : tripNote ? (
          <section
            aria-label="Today's ride"
            className={`st-rise-2 flex flex-col items-start gap-2 p-6 ${
              tripNote.tone === 'paused'
                ? 'rounded-[28px] border border-sky-300/20 bg-[radial-gradient(ellipse_at_100%_0%,rgba(56,189,248,0.14),transparent_55%),var(--st-card)]'
                : 'st-card'
            }`}
          >
            <span className={`grid h-11 w-11 place-items-center rounded-2xl ${tripNote.tone === 'paused' ? 'bg-[var(--st-info-soft)] text-[var(--st-info-text)]' : 'bg-[var(--st-raised)] text-[var(--st-muted)]'}`}>
              <Icon name={tripNote.icon ?? 'calendar'} size={22} />
            </span>
            <h2 className="mt-1 text-xl font-bold">{tripNote.title}</h2>
            <p className="text-[15px] leading-6 text-[var(--st-muted)]">{tripNote.text}</p>
            {(tripNote.action || tripNote.secondary) && (
              <div className="mt-2 flex flex-wrap gap-2">
                {tripNote.action &&
                  (tripNote.action.primary ? (
                    <PrimaryButton onClick={tripNote.action.onClick} className="!w-auto px-5">
                      <Icon name="plus" size={18} /> {tripNote.action.label}
                    </PrimaryButton>
                  ) : (
                    <GhostButton onClick={tripNote.action.onClick}>{tripNote.action.label}</GhostButton>
                  ))}
                {tripNote.secondary?.href ? (
                  <a href={tripNote.secondary.href} className="st-press inline-flex min-h-12 items-center gap-2 rounded-2xl border border-[var(--st-line-strong)] px-5 text-[15px] font-semibold">
                    <Icon name="phone" size={17} /> {tripNote.secondary.label}
                  </a>
                ) : (
                  tripNote.secondary && <GhostButton onClick={tripNote.secondary.onClick}>{tripNote.secondary.label}</GhostButton>
                )}
              </div>
            )}
          </section>
        ) : null}

        {belowTrip}

        <div className="st-rise-3 grid grid-cols-2 gap-3">
          {tomorrowSkipped ? (
            <QuickAction icon="calendar" label="Riding tomorrow? Undo" hint="You skipped tomorrow" active onClick={onToggleTomorrow} />
          ) : (
            <QuickAction icon="calendar" label="Skip a ride" hint="Today, tomorrow or more" onClick={() => setSkipOpen(true)} />
          )}
          <QuickAction icon="clock" label="Change a time" disabled={!canChangeTime} hint={canChangeTime ? 'Pickup or return' : 'Once your route is set'} onClick={onChangeTime} />
        </div>

        {skipOpen && (
          <Sheet title="Skip a ride" subtitle="Your seat goes to someone else for that day" onClose={() => setSkipOpen(false)}>
            <ul className="grid gap-2">
              {skipChoices.map((choice) => (
                <li key={choice.key}>
                  <button
                    type="button"
                    onClick={() => {
                      setSkipOpen(false);
                      choice.onClick();
                    }}
                    className="st-press flex min-h-16 w-full items-center gap-3 rounded-2xl border border-[var(--st-line-strong)] px-4 text-left hover:border-yellow-300/30"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold">{choice.label}</span>
                      <span className="block text-[13px] text-[var(--st-muted)]">{choice.hint}</span>
                    </span>
                    <Glyph name="chevron" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </Sheet>
        )}

        {slots}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:row-span-2">
        <section aria-label="Coming up" className="st-card st-rise-3 divide-y divide-[var(--st-line)] px-5">
          {ride && (
            <Row icon="route" label="Return today" value={ride.dropoff ?? 'Not set'} />
          )}
          <Row icon="calendar" label="Tomorrow" value={tomorrow.text} action={tomorrow.onPlan ? { label: 'Add', onClick: tomorrow.onPlan } : undefined} />
          {nextHoliday && <Row icon="snow" label={`No service · ${nextHoliday.date}`} value={nextHoliday.reason} />}
        </section>

        {rating && <RateRide key={rating.leg} leg={rating.leg} onSubmit={rating.onSubmit} />}
        {side}
      </div>
      {record}
    </div>
  );
}

function Row({ icon, label, value, action }: { icon: IconName; label: string; value: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="flex min-h-14 items-center gap-3 py-3">
      <Icon name={icon} size={18} className="shrink-0 text-[var(--st-muted)]" />
      <span className="min-w-0 flex-1 text-[15px] leading-snug text-zinc-300">{label}</span>
      <span className="max-w-[55%] text-right text-[15px] font-semibold">{value}</span>
      {action && (
        <button type="button" onClick={action.onClick} aria-label={`${action.label} ${label.toLowerCase()}’s ride`} className="st-press -my-1 min-h-10 shrink-0 rounded-xl border border-yellow-300/35 px-3 text-sm font-semibold text-[var(--st-gold-text)]">
          {action.label}
        </button>
      )}
    </div>
  );
}

function QuickAction({ icon, label, onClick, active, disabled, hint }: { icon: IconName; label: string; onClick: () => void; active?: boolean; disabled?: boolean; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active ?? undefined}
      className={`st-press flex min-h-[76px] flex-col items-start justify-center gap-1.5 rounded-[20px] border px-4 py-3 text-left disabled:opacity-45 ${
        active ? 'border-red-300/40 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]' : 'border-[var(--st-line-strong)] bg-[var(--st-card)] hover:border-yellow-300/30'
      }`}
    >
      <Icon name={icon} size={20} className={active ? '' : 'text-[var(--st-gold)]'} />
      <span className="text-[15px] font-semibold leading-tight">{label}</span>
      {hint && <span className="text-xs text-[var(--st-muted)]">{hint}</span>}
    </button>
  );
}

const STEPS: Record<TripLeg, string[]> = {
  morning: ['Left', 'On the way', 'Near', 'Picked up'],
  evening: ['Campus', 'On the way', '', 'Home'],
};

/** Re-renders every second while a wait timer runs, else every 20 seconds. */
function useClock(fast: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), fast ? 1000 : 20_000);
    return () => window.clearInterval(timer);
  }, [fast]);
  return now;
}

function TripCard({ ride, live, van, onConfirmSeat, confirming, waitMinutes }: { ride: TodayRide; live: LiveTrip | null; van: VanLive | null; onConfirmSeat: () => void; confirming: boolean; waitMinutes: number }) {
  const leg = live?.leg ?? 'morning';
  const stage = live?.stage ?? 'waiting';
  const nowMs = useClock(Boolean(ride.arrivedAt) && leg === 'morning' && stage !== 'onboard' && stage !== 'done');
  const countdown = pickupCountdown({
    leg,
    stage,
    pickupMinutes: clockMinutes(ride.pickupAt),
    nowMinutes: pakistanMinutes(new Date(nowMs)),
    arrivedAt: ride.arrivedAt,
    nowMs,
    waitMinutes,
  });
  const moving = stage === 'left' || stage === 'near';
  const time = leg === 'morning' ? ride.pickup : ride.dropoff;
  // Minutes until the van reaches the stop, from its live position (morning pickups).
  const eta =
    leg === 'morning' && moving && van?.point && van.stop ? etaMinutes(distanceKm(van.point, van.stop), van.van?.speed_kmh) : null;
  const statusText = live?.problem ? `Delay: ${PROBLEM_LABELS[live.problem].toLowerCase()}` : STAGE_TEXT[leg][stage];
  // Asked until the ride itself answers it.
  const askSeat = !ride.seatConfirmed && !ride.marked && stage !== 'onboard' && stage !== 'done' && (leg === 'morning' || stage === 'waiting');
  const atStop = leg === 'morning' && stage !== 'onboard' && stage !== 'done' && Boolean(ride.arrivedAt);

  // One buzz when the van reaches the stop while the app is open.
  useEffect(() => {
    if (!atStop) return;
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      /* no vibration on this device */
    }
  }, [atStop]);

  if (atStop) return <VanAtStop ride={ride} nowMs={nowMs} waitMinutes={waitMinutes} />;

  return (
    <section
      aria-label="Today's ride"
      className="st-rise-2 relative overflow-hidden rounded-[28px] border border-yellow-300/20 bg-[radial-gradient(ellipse_at_100%_0%,rgba(232,187,64,0.16),transparent_55%),var(--st-card)] p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <p role="status" className={`flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.1em] ${live?.problem ? 'text-[var(--st-bad-text)]' : stage === 'waiting' ? 'text-[var(--st-muted)]' : 'text-[var(--st-good-text)]'}`}>
          <span className={`h-2 w-2 rounded-full ${live?.problem ? 'bg-red-300' : stage === 'waiting' ? 'bg-zinc-500' : 'bg-emerald-300'} ${moving || live?.problem ? 'st-live' : ''}`} />
          {statusText}
        </p>
        <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-zinc-300">{leg === 'morning' ? 'Morning' : 'Return'}</span>
      </div>

      {moving && van?.point && <TrailMap van={van} eta={eta} />}

      {eta !== null ? (
        <p className="mt-4 flex items-baseline gap-2" aria-live="polite">
          <span className="text-[64px] font-extrabold leading-[0.9] tracking-[-0.04em]">{eta}</span>
          <span className="text-[22px] font-semibold text-zinc-300">min away</span>
        </p>
      ) : (
        <p className="ee-mono mt-4 text-[44px] font-semibold leading-none tracking-tight sm:text-5xl">{time ?? '—'}</p>
      )}
      <p className="mt-2 flex items-center gap-2 text-[15px] text-zinc-200">
        <Icon name="pin" size={17} className="shrink-0 text-[var(--st-gold)]" />
        <span className="min-w-0 truncate">
          {leg === 'morning' ? 'Pickup' : 'Drop-off'}
          {eta !== null && time ? ` ${time}` : ''} · {ride.stop ?? 'Stop not set'}
        </span>
      </p>
      {countdown && (
        <p
          aria-live="polite"
          className={`mt-3 inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 text-[15px] font-bold ${
            countdown.tone === 'bad'
              ? 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]'
              : countdown.tone === 'gold'
                ? 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]'
                : 'bg-white/[0.06] text-zinc-200'
          }`}
        >
          <Icon name="clock" size={16} className={countdown.urgent ? 'st-live' : ''} />
          <span className="ee-mono">{countdown.text}</span>
        </p>
      )}

      <div className="mt-6" aria-hidden="true">
        <div className="relative h-2 rounded-full bg-white/[0.08]">
          <div className="st-fill absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-yellow-300/60 to-[var(--st-gold)]" style={{ width: `${live?.progress ?? 4}%` }} />
          <span
            className={`st-van absolute top-1/2 grid h-9 w-9 place-items-center rounded-full bg-[var(--st-gold)] text-[#06080c] shadow-[0_6px_18px_rgba(232,187,64,0.45)] ${moving ? 'st-van-bob' : ''}`}
            style={{ left: `${Math.min(Math.max(live?.progress ?? 4, 5), 95)}%`, transform: 'translate(-50%, -50%)' }}
          >
            <Icon name="van" size={18} />
          </span>
        </div>
        <div className="mt-3 grid grid-cols-4 text-[11px] font-medium text-[var(--st-muted)]">
          {STEPS[leg].map((step, index) => (
            <span key={index} className={index === 0 ? 'text-left' : index === 3 ? 'text-right' : 'text-center'}>
              {step}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3 rounded-2xl bg-black/25 p-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--st-raised)] text-sm font-bold">{initials(ride.driverName ?? 'Driver')}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">
            {ride.driverName ?? 'Driver'}
            {ride.vehicle ? ` · Van ${ride.vehicle}` : ''}
          </p>
          <p className="text-[13px] text-[var(--st-muted)]">Your driver today</p>
        </div>
        {ride.driverPhone && (
          <a href={telHref(ride.driverPhone)} className="st-press flex min-h-11 items-center gap-2 rounded-xl bg-[var(--st-good-soft)] px-4 text-sm font-bold text-[var(--st-good-text)]">
            <Icon name="phone" size={17} /> Call
          </a>
        )}
      </div>

      {askSeat && (
        <div className="mt-3 flex flex-col gap-2.5 rounded-2xl border border-yellow-300/20 bg-[var(--st-gold-soft)] p-3">
          <p className="px-1 text-[15px] font-semibold text-[var(--st-gold-text)]">Will you ride today?</p>
          <SwipeConfirm label="Swipe to confirm seat" busyLabel={confirming ? 'Confirming…' : 'Seat confirmed'} busy={confirming} onConfirm={onConfirmSeat} />
        </div>
      )}
    </section>
  );
}

/**
 * The driver tapped "I'm here" at this rider's stop: the whole card turns
 * gold with the van's number and the wait left, the same timer the driver sees.
 */
function VanAtStop({ ride, nowMs, waitMinutes }: { ride: TodayRide; nowMs: number; waitMinutes: number }) {
  const wait = stopWait(ride.arrivedAt, nowMs, waitMinutes);
  const over = !wait || wait.left === 0;
  return (
    <section aria-label="Your van is at the stop" className="st-rise-2 st-arrived relative overflow-hidden rounded-[28px] bg-[var(--st-gold)] p-5 text-[#06080c] sm:p-6">
      <p role="status" className="flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-[0.1em]">
        <span className="st-live h-2 w-2 rounded-full bg-[#06080c]" />
        Van is here
      </p>
      <h2 className="mt-3 text-[30px] font-extrabold leading-[1.05] tracking-[-0.02em]">Your van is at the stop</h2>
      <p className="mt-2 flex items-center gap-2 text-[15px] font-semibold">
        <Icon name="pin" size={17} className="shrink-0" />
        <span className="min-w-0 truncate">{ride.stop ?? 'Your stop'}</span>
      </p>

      <div className="mt-5 flex items-end justify-between gap-4 rounded-2xl bg-black/[0.12] p-4">
        <div aria-live="polite">
          <p className="text-[13px] font-bold uppercase tracking-[0.08em] opacity-75">{over ? 'Wait is over' : 'Leaves in'}</p>
          <p className={`mt-1 text-[52px] leading-none ${over ? 'whitespace-nowrap text-[44px] font-extrabold tracking-[-0.03em]' : 'ee-mono font-semibold tracking-tight'}`}>{over ? 'Go now' : clockText(wait.left)}</p>
        </div>
        {ride.vehicle && (
          <div className="shrink-0 rounded-xl border-2 border-[#06080c] bg-white px-3 py-1.5 text-center leading-none">
            <p className="text-[10px] font-bold uppercase tracking-wider">Van</p>
            <p className="ee-mono mt-1 text-xl font-bold">{ride.vehicle}</p>
          </div>
        )}
      </div>
      <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-black/[0.15]">
        <div className="h-full rounded-full bg-[#06080c] transition-[width] duration-1000 ease-linear" style={{ width: `${(1 - (wait?.used ?? 1)) * 100}%` }} />
      </div>
      <p className="mt-3 text-sm font-medium opacity-80">
        {over ? 'The driver may leave any moment. Call if you are close.' : `The van waits ${waitMinutes} min. Boarding after that is ½ strike.`}
      </p>

      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-black/[0.12] p-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#06080c] text-sm font-bold text-[var(--st-gold)]">{initials(ride.driverName ?? 'Driver')}</span>
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{ride.driverName ?? 'Your driver'}</p>
        {ride.driverPhone && (
          <a href={telHref(ride.driverPhone)} className="st-press flex min-h-11 items-center gap-2 rounded-xl bg-[#06080c] px-4 text-sm font-bold text-[var(--st-gold)]">
            <Icon name="phone" size={17} /> Call
          </a>
        )}
      </div>

    </section>
  );
}

function RateRide({ leg, onSubmit }: { leg: TripLeg; onSubmit: (stars: number, issues: RideIssue[], note: string) => Promise<boolean> }) {
  const [stars, setStars] = useState(0);
  const [issues, setIssues] = useState<RideIssue[]>([]);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <section aria-label="Rate your ride" className="st-card st-rise flex items-center gap-3 p-5">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--st-good-soft)] text-[var(--st-good-text)]">
          <Icon name="check" size={20} />
        </span>
        <p className="text-[15px] font-semibold">Thanks! Your feedback goes straight to the office.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="rate-title" className="st-card st-rise-4 p-5">
      <CardHead id="rate-title" title={`How was ${leg === 'morning' ? "this morning's" : "today's return"} ride?`} hint="Only the office sees this." />
      <div role="radiogroup" aria-label="Stars" className="flex justify-between gap-1">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={stars === value}
            aria-label={`${value} star${value === 1 ? '' : 's'}`}
            onClick={() => setStars(value)}
            className={`st-star st-press grid h-12 w-12 place-items-center rounded-2xl ${value <= stars ? 'text-[var(--st-gold)]' : 'text-zinc-700'}`}
          >
            <Glyph name="star" size={34} />
          </button>
        ))}
      </div>
      {stars > 0 && (
        <div className="st-rise mt-4 grid gap-3">
          {stars <= 3 && (
            <div>
              <p className="mb-2 text-sm font-semibold text-zinc-300">What went wrong?</p>
              <div className="flex flex-wrap gap-2">
                {RIDE_ISSUES.map((issue) => {
                  const on = issues.includes(issue.key);
                  return (
                    <button
                      key={issue.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setIssues((list) => (on ? list.filter((item) => item !== issue.key) : [...list, issue.key]))}
                      className={`st-press min-h-10 rounded-full border px-3.5 text-sm font-semibold ${on ? 'border-red-300/40 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]' : 'border-[var(--st-line-strong)] text-zinc-300'}`}
                    >
                      {issue.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <label className="text-sm font-semibold text-zinc-300">
            {stars <= 3 ? 'Tell us more' : 'Anything to add?'} <span className="font-normal text-[var(--st-muted)]">(optional)</span>
            <textarea value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} className={`${inputClass} mt-2 py-3`} />
          </label>
          <PrimaryButton
            busy={sending}
            disabled={sending}
            onClick={async () => {
              setSending(true);
              const ok = await onSubmit(stars, stars <= 3 ? issues : [], note);
              setSending(false);
              if (ok) setDone(true);
            }}
          >
            {sending ? 'Sending…' : 'Send feedback'}
          </PrimaryButton>
        </div>
      )}
    </section>
  );
}

const MAP_W = 320;
const MAP_H = 128;

/**
 * A sketch of the trip, not a street map: the van's trail since you opened the
 * app, where it is now and your stop, to scale and north up. The full street
 * map is in "Where's my van" below.
 */
function TrailMap({ van, eta }: { van: VanLive; eta: number | null }) {
  const drawn = projectTrail({ trail: van.trail, van: van.point, stop: van.stop, width: MAP_W, height: MAP_H, pad: 20 });
  if (!drawn?.van) return null;
  const fresh = van.van ? freshness(van.van.updated_at, van.now) : null;
  const trail = drawn.trail.map((p) => `${p.x},${p.y}`).join(' ');
  const label = eta !== null ? `Map sketch: the van is about ${eta} minutes from your stop` : 'Map sketch: where the van is now';

  return (
    <div className="relative mt-4 overflow-hidden rounded-2xl border border-[var(--st-line)] bg-[#0b0e13]">
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label={label} className="block h-32 w-full">
        <defs>
          <pattern id="trail-grid" width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M16 0H0V16" fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={MAP_W} height={MAP_H} fill="url(#trail-grid)" />
        {drawn.stop && (
          <line x1={drawn.van.x} y1={drawn.van.y} x2={drawn.stop.x} y2={drawn.stop.y} stroke="#e8bb40" strokeOpacity="0.4" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" />
        )}
        {drawn.trail.length > 1 && <polyline points={trail} fill="none" stroke="#e8bb40" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}
        {drawn.stop && (
          <g>
            <circle cx={drawn.stop.x} cy={drawn.stop.y} r="9" fill="#06080c" stroke="#e8bb40" strokeWidth="3" />
            <text x={Math.min(Math.max(drawn.stop.x, 30), MAP_W - 30)} y={drawn.stop.y < 32 ? drawn.stop.y + 24 : drawn.stop.y - 15} textAnchor="middle" fill="#f1cf6c" fontSize="11" fontWeight="700">
              Your stop
            </text>
          </g>
        )}
        <circle className="st-live" cx={drawn.van.x} cy={drawn.van.y} r="15" fill="#e8bb40" fillOpacity="0.2" />
        <circle cx={drawn.van.x} cy={drawn.van.y} r="7.5" fill="#e8bb40" stroke="#06080c" strokeWidth="3" />
      </svg>
      {fresh && (
        <span className={`absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold ${fresh.stale ? 'text-[var(--st-bad-text)]' : 'text-zinc-300'}`}>
          {fresh.stale ? `Last seen ${fresh.label}` : `Live · ${fresh.label}`}
        </span>
      )}
    </div>
  );
}
