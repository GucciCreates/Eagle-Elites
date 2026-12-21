'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import Hills from '@/components/brand/hills';
import LiveRouteCard, { vanStatus, type VanStatus } from '@/components/student/live-route-card';
import { CardHead, Glyph, GhostButton, inputClass, PrimaryButton, Switch } from '@/components/student/ui';
import SwipeConfirm from '@/components/student/swipe-confirm';
import type { VanLive } from '@/components/student/use-van-live';
import { campusOf } from '@/lib/map/places';
import type { TripLeg } from '@/lib/ops/trip-messages';
import { normalizePkPhone } from '@/lib/phone';
import { RIDE_ISSUES, clockMinutes, clockText, initials, pakistanMinutes, pickupCountdown, stopWait, type LiveTrip, type RideIssue } from '@/lib/student/trip-live';

export type Banner = { tone: 'gold' | 'red' | 'blue'; icon: IconName; text: string; action: string; onAction: () => void };

/** The fee in one line: "Paid · Next fee 15 February". */
export type FeeLine = { tone: 'good' | 'gold' | 'red'; status: string; text: string };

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
  /** Booked on a run the office hasn't put a van on yet. */
  noVanYet?: boolean;
  /** The van for the way back, when it isn't this one. */
  returnVan?: string | null;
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
  /** "Tue", or "Tue 7:15 AM" with a ride planned. */
  when: string;
  /** Why there's no ride ("Seat paused", "No service", "No ride booked"); null with one. */
  text: string | null;
  /** Riding switch state; null when it can't be changed. */
  skip: { skipped: boolean; locked: boolean } | null;
  /** Set when tomorrow has no ride and one can still be added. */
  onPlan?: () => void;
};

const BANNER_TONE = {
  gold: 'border-transparent bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  red: 'border-transparent bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
  blue: 'border-transparent bg-[var(--st-info-soft)] text-[var(--st-info-text)]',
} as const;

const FEE_TONE = {
  good: 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
  gold: 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  red: 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
} as const;

const telHref = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('92')) return `tel:+${digits}`;
  if (digits.startsWith('0')) return `tel:+92${digits.slice(1)}`;
  return `tel:${phone}`;
};

export default function HomeTab({
  banner,
  ride,
  campus,
  live,
  van = null,
  tripNote,
  onConfirmSeat,
  confirming,
  tomorrow,
  onToggleTomorrow,
  bookedUntil,
  onBook,
  fee,
  onFees,
  stillRiding,
  rating,
  slots,
  nextOff,
  onCantMakeIt,
  onMissedVan = null,
  canCancelToday,
  cutoffLabel,
  waitMinutes,
  photoCard = null,
  safety,
}: {
  banner: Banner | null;
  ride: TodayRide | null;
  /** The rider's campus ("NUST H-12"), for the return side of the ticket. */
  campus: string | null;
  live: LiveTrip | null;
  /** The van's shared position while the trip runs (mini map, minutes away). */
  van?: VanLive | null;
  /** Shown instead of the trip card when there's no ride today. */
  tripNote: TripNote | null;
  onConfirmSeat: () => void;
  confirming: boolean;
  tomorrow: Tomorrow;
  onToggleTomorrow: () => void;
  /** Last booked day, "Fri 15 May". */
  bookedUntil: string | null;
  /** Opens booking; null while the card above already asks for it. */
  onBook: (() => void) | null;
  fee: FeeLine | null;
  onFees: () => void;
  /** Asked after three missed days in a row. */
  stillRiding: { missed: number; busy: boolean; onAnswer: (riding: boolean) => void } | null;
  rating: { leg: TripLeg; onSubmit: (stars: number, issues: RideIssue[], note: string) => Promise<boolean> } | null;
  slots: ReactNode;
  /** The next holiday or university break, when it is near. */
  nextOff: { date: string; reason: string } | null;
  /** "Can't make it?" (after the cutoff, or today before pickup); null to hide. */
  onCantMakeIt: (() => void) | null;
  /** The van home has gone without them; null to hide. */
  onMissedVan?: (() => void) | null;
  /** Today's ride can still be called off (before the van reaches you). */
  canCancelToday: boolean;
  /** e.g. "9:00 PM": free skips for tomorrow close then. */
  cutoffLabel: string;
  waitMinutes: number;
  /** Passport photo prompt for existing riders who haven't added one yet. */
  photoCard?: ReactNode;
  /** Safety and SOS, always last and always there. */
  safety: ReactNode;
}) {
  const tomorrowSkipped = Boolean(tomorrow.skip?.skipped);
  const now = useRideNow({ ride, live, van, campus, waitMinutes });

  return (
    <>
    <HomeHero status={now?.status ?? null} progress={live?.progress ?? 4} note={ride ? null : tripNote} />
    <div className="relative -mt-3 grid grid-cols-1 gap-4 lg:mt-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] lg:items-start lg:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {photoCard}
        {ride && now ? (
          <TodayCards ride={ride} now={now} campus={campus} live={live} van={van} onConfirmSeat={onConfirmSeat} confirming={confirming} waitMinutes={waitMinutes} />
        ) : null}

        {ride && canCancelToday && onCantMakeIt && (
          <button type="button" onClick={onCantMakeIt} className="st-press st-rise-2 -my-1 min-h-11 justify-self-center px-4 text-[14.5px] font-semibold text-zinc-300 underline underline-offset-4">
            Can’t make it today?
          </button>
        )}

        {ride && onMissedVan && (
          <GhostButton onClick={onMissedVan} className="st-rise-2">
            <Icon name="clock" size={18} /> I missed my van
          </GhostButton>
        )}

        {stillRiding && (
          <section aria-labelledby="still-title" className="st-card st-rise-2 p-5">
            <h2 id="still-title" className="text-[18px] font-bold tracking-tight">Still riding?</h2>
            <p className="mt-1 text-[14.5px] leading-6 text-zinc-300">You missed your last {stillRiding.missed} booked days. If you stopped riding, your seat can go to someone else.</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <PrimaryButton disabled={stillRiding.busy} onClick={() => stillRiding.onAnswer(true)} className="!px-3">Yes, I am</PrimaryButton>
              <GhostButton disabled={stillRiding.busy} onClick={() => stillRiding.onAnswer(false)} className="!px-3">No, stop my rides</GhostButton>
            </div>
          </section>
        )}

        {banner && (
          <button
            type="button"
            onClick={banner.onAction}
            className={`st-rise-2 st-press flex min-h-14 w-full items-center gap-3 rounded-[18px] border px-4 py-3 text-left ${BANNER_TONE[banner.tone]}`}
          >
            <Icon name={banner.icon} size={20} className="shrink-0" />
            <span className="min-w-0 flex-1 text-[15px] font-semibold">{banner.text}</span>
            <span className="flex shrink-0 items-center gap-1 text-sm font-bold">
              {banner.action}
              <Glyph name="chevron" size={16} />
            </span>
          </button>
        )}

        {slots}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <section aria-label="Coming up" className="st-card st-rise-2 px-4">
          <div className="flex min-h-[76px] items-center justify-between gap-3 py-3.5">
            <div className="min-w-0">
              <p className="text-[16px] font-semibold">Tomorrow · {tomorrow.when}</p>
              <p className="mt-0.5 text-[13.5px] text-[var(--st-muted)]">
                {tomorrow.skip ? `${tomorrow.skip.locked ? 'Closed at' : 'Change it until'} ${cutoffLabel}${tomorrow.skip.locked ? '' : ' tonight'}` : (tomorrow.text ?? 'Pickup')}
              </p>
            </div>
            {tomorrow.skip ? (
              <div className="flex shrink-0 items-center gap-3">
                <span aria-hidden="true" className={`text-[15px] font-semibold ${tomorrowSkipped ? 'text-[var(--st-muted)]' : 'text-[var(--st-good-text)]'}`}>
                  {tomorrowSkipped ? 'Not riding' : 'Riding'}
                </span>
                <Switch
                  label="Riding tomorrow"
                  checked={!tomorrowSkipped}
                  // After the cutoff, stopping goes through "Can't make it" (it can cost points).
                  disabled={tomorrow.skip.locked && (tomorrowSkipped || !onCantMakeIt)}
                  onChange={() => (tomorrow.skip?.locked ? onCantMakeIt?.() : onToggleTomorrow())}
                />
              </div>
            ) : (
              tomorrow.onPlan && (
                <button type="button" onClick={tomorrow.onPlan} aria-label="Add tomorrow’s ride" className="st-press min-h-11 shrink-0 rounded-xl border border-[var(--st-line-strong)] px-4 text-sm font-semibold">
                  Add ride
                </button>
              )
            )}
          </div>
          {nextOff && (
            <p className="flex items-center gap-2 border-t border-[var(--st-line)] py-3 text-[13.5px] text-[var(--st-muted)]">
              <Icon name="snow" size={15} className="shrink-0" />
              <span className="min-w-0">
                No service {nextOff.date}: <span className="text-zinc-200">{nextOff.reason}</span>
              </span>
            </p>
          )}
          {onBook && (
            <div className="flex min-h-[64px] items-center justify-between gap-3 border-t border-[var(--st-line)] py-3">
              <p className="min-w-0 text-[14.5px] text-zinc-300">{bookedUntil ? `Booked until ${bookedUntil}` : 'Nothing booked after this'}</p>
              <button type="button" onClick={onBook} className="st-press flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--st-gold)] px-4 text-[15px] font-bold text-[#101418]">
                <Icon name="plus" size={17} /> Book a ride
              </button>
            </div>
          )}
        </section>

        {fee && (
          <button type="button" onClick={onFees} className="st-card st-press st-rise-3 flex min-h-[76px] w-full items-center gap-3.5 px-4 py-3.5 text-left hover:border-[var(--st-line-strong)]">
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${FEE_TONE[fee.tone]}`}>
              <Icon name="wallet" size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-semibold">Monthly fee</span>
              <span className="mt-0.5 block text-[13.5px] text-[var(--st-muted)]">{fee.text}</span>
            </span>
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold ${FEE_TONE[fee.tone]}`}>{fee.status}</span>
          </button>
        )}

        {rating && <RateRide key={rating.leg} leg={rating.leg} onSubmit={rating.onSubmit} />}
        {safety}
      </div>
    </div>
    </>
  );
}

/** Re-renders every second while a wait timer runs, else every 20 seconds. */
function useClock(fast: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), fast ? 1000 : 20_000);
    return () => window.clearInterval(timer);
  }, [fast]);
  return now;
}

/** The live ride, worked out once for the header and the cards under it. */
function useRideNow({ ride, live, van, campus, waitMinutes }: { ride: TodayRide | null; live: LiveTrip | null; van: VanLive | null; campus: string | null; waitMinutes: number }) {
  const leg = live?.leg ?? 'morning';
  const stage = live?.stage ?? 'waiting';
  const atStop = leg === 'morning' && stage !== 'onboard' && stage !== 'done' && Boolean(ride?.arrivedAt);
  const nowMs = useClock(atStop);
  if (!ride) return null;
  const countdown = pickupCountdown({
    leg,
    stage,
    pickupMinutes: clockMinutes(ride.pickupAt),
    nowMinutes: pakistanMinutes(new Date(nowMs)),
    arrivedAt: ride.arrivedAt,
    nowMs,
    waitMinutes,
  });
  return { leg, stage, atStop, nowMs, status: vanStatus({ live, van, atStop, countdown, stopName: ride.stop, campus, times: { pickup: ride.pickup, dropoff: ride.dropoff } }) };
}

const STATUS_TONE: Record<VanStatus['tone'], string> = {
  good: 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]',
  gold: 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  bad: 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
  muted: 'bg-[var(--st-card)] text-[var(--st-muted)]',
};

/** The top of Home: the one thing to know now, over the seal's hills, with the coaster as far along as the van is. */
function HomeHero({ status, progress, note }: { status: VanStatus | null; progress: number; note: TripNote | null }) {
  if (!status && !note) return null;
  const headline = status?.headline ?? note!.title;
  return (
    <section
      aria-label={status ? 'Van status' : "Today's ride"}
      className="ee-sky relative -mx-4 -mt-2 overflow-hidden px-5 pb-[118px] pt-2 sm:-mx-6 sm:px-7 lg:mx-0 lg:mt-0 lg:rounded-[22px] lg:border lg:border-[var(--st-line)] lg:pt-6"
    >
      {status ? (
        <p role="status" className={`inline-flex min-h-7 items-center gap-2 rounded-full px-3 text-[13px] font-semibold ${STATUS_TONE[status.tone]}`}>
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full bg-current ${status.pulse ? 'st-live' : ''}`} />
          {status.pill}
        </p>
      ) : (
        <span className={`grid h-11 w-11 place-items-center rounded-full ${note!.tone === 'paused' ? 'bg-[var(--st-info-soft)] text-[var(--st-info-text)]' : 'bg-[var(--st-card)] text-[var(--st-info-text)]'}`}>
          <Icon name={note!.icon ?? 'calendar'} size={21} />
        </span>
      )}
      <h2 className={`mt-2.5 text-balance font-extrabold tracking-[-0.03em] ${headline.length > 16 ? 'text-[27px] leading-[1.12]' : 'text-[38px] leading-[1.05]'}`}>{headline}</h2>
      {(status ? status.text : note!.text) && <p className="mt-1.5 max-w-xl text-[15px] leading-6 text-[var(--st-muted)]">{status ? status.text : note!.text}</p>}
      {note && (note.action || note.secondary) && (
        <div className="relative z-10 mt-4 flex flex-wrap gap-2.5">
          {note.action &&
            (note.action.primary ? (
              <PrimaryButton onClick={note.action.onClick} className="!w-auto px-5">
                <Icon name="plus" size={18} /> {note.action.label}
              </PrimaryButton>
            ) : (
              <GhostButton onClick={note.action.onClick}>{note.action.label}</GhostButton>
            ))}
          {note.secondary?.href ? (
            <a href={note.secondary.href} className="st-press inline-flex min-h-12 items-center gap-2 rounded-2xl border border-[var(--st-line-strong)] bg-[var(--st-card)] px-5 text-[15px] font-semibold">
              <Icon name="phone" size={17} /> {note.secondary.label}
            </a>
          ) : (
            note.secondary && <GhostButton onClick={note.secondary.onClick}>{note.secondary.label}</GhostButton>
          )}
        </div>
      )}
      <Hills bus={status ? 4 + progress * 0.72 : undefined} />
    </section>
  );
}

/** Today's ride: the ticket with both times, the van and the seat, then where the van is. */
function TodayCards({ ride, now, campus, live, van, onConfirmSeat, confirming, waitMinutes }: { ride: TodayRide; now: NonNullable<ReturnType<typeof useRideNow>>; campus: string | null; live: LiveTrip | null; van: VanLive | null; onConfirmSeat: () => void; confirming: boolean; waitMinutes: number }) {
  const { leg, stage, atStop, nowMs, status } = now;

  // One buzz when the van reaches the stop while the app is open.
  useEffect(() => {
    if (!atStop) return;
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      /* no vibration on this device */
    }
  }, [atStop]);

  const moving = stage === 'left' || stage === 'near';
  return (
    <>
      {atStop ? <VanAtStop ride={ride} nowMs={nowMs} waitMinutes={waitMinutes} /> : <Ticket ride={ride} campus={campus} leg={leg} stage={stage} onConfirmSeat={onConfirmSeat} confirming={confirming} />}
      {/* With the van at the stop, the map stays only if there's a position to show. */}
      {(!atStop || (moving && van?.point)) && (
        <LiveRouteCard live={live} van={van} vehicle={ride.vehicle} stopName={ride.stop} campus={campusOf(campus)} atStop={atStop} status={status} />
      )}
    </>
  );
}

const circleButton = 'st-press grid h-12 w-12 place-items-center rounded-full border';

/** Today's ride as a boarding pass: pickup and return, the van and driver, and the seat. */
function Ticket({ ride, campus, leg, stage, onConfirmSeat, confirming }: { ride: TodayRide; campus: string | null; leg: TripLeg; stage: LiveTrip['stage']; onConfirmSeat: () => void; confirming: boolean }) {
  // Asked until the ride itself answers it.
  const askSeat = !ride.noVanYet && !ride.seatConfirmed && !ride.marked && stage !== 'onboard' && stage !== 'done' && (leg === 'morning' || stage === 'waiting');
  const whatsapp = normalizePkPhone(ride.driverPhone);
  const driver = ride.driverName ?? 'Driver';
  const side = (label: string, time: string | null, place: string, end: boolean) => (
    <div className={`min-w-0 ${end ? 'text-right' : ''}`}>
      <p className="text-[13px] text-[var(--st-muted)]">{label}</p>
      <p className="mt-0.5 whitespace-nowrap text-[24px] font-extrabold leading-tight tracking-[-0.03em] tabular-nums min-[400px]:text-[26px]">{time ?? '—'}</p>
      <p className="mt-0.5 line-clamp-2 text-[14px] leading-[1.3] text-[var(--st-muted)]">{place}</p>
    </div>
  );
  return (
    <section aria-label="Today's ride" className="st-card st-ticket st-rise-2 relative overflow-hidden pl-[7px] shadow-[0_18px_34px_-24px_rgba(16,20,24,0.4)]">
      <span aria-hidden="true" className="ee-four-y absolute inset-y-0 left-0 w-[7px]" />
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 pb-4 pt-4">
        {side('Pickup', ride.pickup, ride.stop ?? 'Stop not set', false)}
        <Icon name="arrow-right" size={19} className="text-[var(--st-muted)]" />
        {side('Return', ride.dropoff, campus ? `From ${campus}` : 'From campus', true)}
      </div>
      <div aria-hidden="true" className="mx-4 border-t-[1.5px] border-dashed border-[var(--st-line-strong)]" />
      <div className="px-4 pb-4 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            {ride.vehicle ? (
              <p className="shrink-0">
                <span className="sr-only">Your van</span>
                <span className="ee-plate px-3 py-2 text-[18px] leading-none">{ride.vehicle}</span>
              </p>
            ) : (
              <span className="inline-flex min-h-8 items-center rounded-lg bg-[var(--st-gold-soft)] px-2.5 text-[15px] font-semibold text-[var(--st-gold-text)]">Van to be set</span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold">{ride.noVanYet ? 'The office is choosing your van' : driver}</p>
              {!ride.noVanYet && ride.driverName && <p className="text-[13px] text-[var(--st-muted)]">Your driver</p>}
              {ride.returnVan && (
                <p className="text-[13px] text-[var(--st-muted)]">
                  Return in <b className="font-semibold text-zinc-200">{ride.returnVan}</b>
                </p>
              )}
            </div>
          </div>
          {ride.driverPhone && (
            <div className="flex shrink-0 gap-2">
              <a href={telHref(ride.driverPhone)} aria-label={`Call ${driver}`} className={`${circleButton} border-[var(--st-line-strong)] bg-[var(--st-card)]`}>
                <Icon name="phone" size={20} />
              </a>
              {whatsapp && (
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" aria-label={`Message ${driver} on WhatsApp`} className={`${circleButton} st-solid border-transparent bg-[#0f8345]`}>
                  <Icon name="whatsapp" size={22} />
                </a>
              )}
            </div>
          )}
        </div>

        {askSeat ? (
          <div className="mt-5">
            <SwipeConfirm label={leg === 'morning' ? 'Swipe to confirm morning seat' : 'Swipe to confirm return seat'} busyLabel={confirming ? 'Confirming…' : 'Seat confirmed'} busy={confirming} onConfirm={onConfirmSeat} />
          </div>
        ) : (
          ride.seatConfirmed &&
          !ride.noVanYet &&
          stage !== 'done' && (
            <p className="mt-3.5 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--st-good-soft)] text-[15px] font-bold text-[var(--st-good-text)]">
              <Icon name="check" size={18} strokeWidth={2.4} /> Seat confirmed
            </p>
          )
        )}
      </div>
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
    <section aria-label="Your van is at the stop" className="st-rise-2 st-arrived relative overflow-hidden rounded-[18px] bg-[var(--st-gold)] p-5 text-[#101418] sm:p-6">
      <p role="status" className="flex items-center gap-2 text-[14px] font-bold">
        <span className="st-live h-2 w-2 rounded-full bg-[#101418]" />
        Van is here
      </p>
      <h2 className="mt-3 text-[30px] font-extrabold leading-[1.05] tracking-[-0.02em]">Your van is at the stop</h2>
      <p className="mt-2 flex items-center gap-2 text-[15px] font-semibold">
        <Icon name="pin" size={17} className="shrink-0" />
        <span className="min-w-0 truncate">{ride.stop ?? 'Your stop'}</span>
      </p>

      <div className="mt-5 flex items-end justify-between gap-4 rounded-2xl bg-black/[0.12] p-4">
        <div aria-live="polite">
          <p className="text-[14px] font-bold">{over ? 'Wait is over' : 'Leaves in'}</p>
          <p className={`mt-1 text-[52px] leading-none ${over ? 'whitespace-nowrap text-[44px] font-extrabold tracking-[-0.03em]' : 'ee-mono font-semibold tracking-tight'}`}>{over ? 'Go now' : clockText(wait.left)}</p>
        </div>
        {ride.vehicle && (
          <p className="shrink-0 rounded-xl bg-[#101418] px-3.5 py-2.5 text-[22px] font-extrabold leading-none text-[var(--st-gold)]">
            <span className="sr-only">Van </span>
            {ride.vehicle}
          </p>
        )}
      </div>
      <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-black/[0.15]">
        <div className="h-full rounded-full bg-[#101418] transition-[width] duration-1000 ease-linear" style={{ width: `${(1 - (wait?.used ?? 1)) * 100}%` }} />
      </div>
      <p className="mt-3 text-sm font-medium">
        {over ? 'The driver may leave any moment. Call if you are close.' : `The van waits ${waitMinutes} min. Boarding after that takes 5 points off your score.`}
      </p>

      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-black/[0.12] p-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#101418] text-sm font-bold text-[var(--st-gold)]">{initials(ride.driverName ?? 'Driver')}</span>
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{ride.driverName ?? 'Your driver'}</p>
        {ride.driverPhone && (
          <a href={telHref(ride.driverPhone)} className="st-press flex min-h-11 items-center gap-2 rounded-xl bg-[#101418] px-4 text-sm font-bold text-[var(--st-gold)]">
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
