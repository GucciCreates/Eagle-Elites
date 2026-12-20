'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import LiveRouteCard from '@/components/student/live-route-card';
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
  gold: 'border-yellow-300/25 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  red: 'border-red-300/25 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
  blue: 'border-sky-300/25 bg-[var(--st-info-soft)] text-[var(--st-info-text)]',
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

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] lg:items-start lg:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {photoCard}
        {ride ? (
          <TodayCards ride={ride} campus={campus} live={live} van={van} onConfirmSeat={onConfirmSeat} confirming={confirming} waitMinutes={waitMinutes} />
        ) : tripNote ? (
          <section
            aria-label="Today's ride"
            className={`st-card st-rise relative flex flex-col items-start gap-2 overflow-hidden p-6 ${
              tripNote.tone === 'paused' ? '!border-sky-300/25 ![background:radial-gradient(ellipse_at_100%_0%,rgba(56,189,248,0.14),transparent_55%),var(--st-card)]' : ''
            }`}
          >
            <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${tripNote.tone === 'paused' ? 'bg-sky-300' : 'bg-[var(--st-gold)]'}`} />
            <span className={`grid h-11 w-11 place-items-center rounded-xl ${tripNote.tone === 'paused' ? 'bg-[var(--st-info-soft)] text-[var(--st-info-text)]' : 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]'}`}>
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
                  <a href={tripNote.secondary.href} className="st-press inline-flex min-h-12 items-center gap-2 rounded-xl border border-[var(--st-line-strong)] px-5 text-[15px] font-semibold">
                    <Icon name="phone" size={17} /> {tripNote.secondary.label}
                  </a>
                ) : (
                  tripNote.secondary && <GhostButton onClick={tripNote.secondary.onClick}>{tripNote.secondary.label}</GhostButton>
                )}
              </div>
            )}
          </section>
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
          <section aria-labelledby="still-title" className="st-card st-rise-2 !border-yellow-300/30 p-5">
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
                {tomorrow.skip ? `${tomorrow.skip.locked ? 'Closed at' : 'Cutoff'} ${cutoffLabel}` : (tomorrow.text ?? 'Pickup')}
              </p>
            </div>
            {tomorrow.skip ? (
              <div className="flex shrink-0 items-center gap-3">
                <span aria-hidden="true" className={`text-[15px] font-semibold ${tomorrowSkipped ? 'text-[var(--st-muted)]' : ''}`}>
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
                <button type="button" onClick={tomorrow.onPlan} aria-label="Add tomorrow’s ride" className="st-press min-h-11 shrink-0 rounded-xl border border-yellow-300/40 px-4 text-sm font-semibold text-[var(--st-gold-text)]">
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
              <button type="button" onClick={onBook} className="st-press flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--st-gold)] px-4 text-[15px] font-bold text-[#06080c]">
                <Icon name="plus" size={17} /> Book a ride
              </button>
            </div>
          )}
        </section>

        {fee && (
          <button type="button" onClick={onFees} className="st-card st-press st-rise-3 flex min-h-[76px] w-full items-center gap-3.5 px-4 py-3.5 text-left hover:border-yellow-300/30">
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

/** "7:15 AM" as "07:15 AM", so both ticket times line up. */
const ticketTime = (time: string | null) => (time ? time.replace(/^(\d):/, '0$1:') : '—');

/** Today's ride: where the van is, then the ticket with both times, the van and the seat. */
function TodayCards({ ride, campus, live, van, onConfirmSeat, confirming, waitMinutes }: { ride: TodayRide; campus: string | null; live: LiveTrip | null; van: VanLive | null; onConfirmSeat: () => void; confirming: boolean; waitMinutes: number }) {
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

  const moving = stage === 'left' || stage === 'near';
  return (
    <>
      {atStop && <VanAtStop ride={ride} nowMs={nowMs} waitMinutes={waitMinutes} />}
      {/* With the van at the stop, the map stays only if there's a position to show. */}
      {(!atStop || (moving && van?.point)) && (
        <LiveRouteCard live={live} van={van} vehicle={ride.vehicle} stopName={ride.stop} campus={campusOf(campus)} atStop={atStop} countdown={countdown} />
      )}
      {!atStop && <Ticket ride={ride} campus={campus} leg={leg} stage={stage} onConfirmSeat={onConfirmSeat} confirming={confirming} />}
    </>
  );
}

const circleButton = 'st-press grid h-12 w-12 place-items-center rounded-full border border-[var(--st-line-strong)] bg-[var(--st-raised)] text-zinc-200 hover:border-yellow-300/40';

/** Today's ride as a boarding pass: pickup and return, the van and driver, and the seat. */
function Ticket({ ride, campus, leg, stage, onConfirmSeat, confirming }: { ride: TodayRide; campus: string | null; leg: TripLeg; stage: LiveTrip['stage']; onConfirmSeat: () => void; confirming: boolean }) {
  // Asked until the ride itself answers it.
  const askSeat = !ride.noVanYet && !ride.seatConfirmed && !ride.marked && stage !== 'onboard' && stage !== 'done' && (leg === 'morning' || stage === 'waiting');
  const whatsapp = normalizePkPhone(ride.driverPhone);
  const driver = ride.driverName ?? 'Driver';
  const side = (label: string, time: string | null, place: string, next: boolean, end: boolean) => (
    <div className={`min-w-0 ${end ? 'text-right' : ''}`}>
      <p className="text-[13px] font-medium uppercase tracking-[0.04em] text-[var(--st-muted)]">{label}</p>
      <p className={`ee-mono mt-1 whitespace-nowrap text-[25px] font-semibold leading-tight tracking-tight sm:text-[28px] ${next ? 'text-[var(--st-gold-text)]' : 'text-white'}`}>{ticketTime(time)}</p>
      <p className="mt-1 truncate text-[13.5px] text-zinc-300">{place}</p>
    </div>
  );
  return (
    <section aria-label="Today's ride" className="st-card st-ticket st-rise-2 relative">
      <span aria-hidden="true" className="pointer-events-none absolute -inset-px overflow-hidden rounded-[18px]">
        <span className="absolute inset-y-0 left-0 w-[5px] bg-[var(--st-gold)]" />
      </span>
      <div className="grid grid-cols-2 gap-4 px-5 pb-5 pt-5">
        {side('Pickup', ride.pickup, ride.stop ?? 'Stop not set', leg === 'morning', false)}
        {side('Return', ride.dropoff, campus ? `From ${campus}` : 'From campus', leg === 'evening', true)}
      </div>
      <div aria-hidden="true" className="st-perforation" />
      <div className="px-5 pb-5 pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            {ride.vehicle ? (
              <p>
                <span className="block text-[13px] font-medium uppercase tracking-[0.04em] text-[var(--st-muted)]">Your van</span>
                <span className="ee-mono mt-1 inline-flex items-center rounded-xl border border-yellow-300/40 bg-[var(--st-gold-soft)] px-3 py-1.5 text-[32px] font-bold leading-none text-[var(--st-gold-text)]">{ride.vehicle}</span>
              </p>
            ) : (
              <span className="inline-flex min-h-8 items-center rounded-lg border border-yellow-300/40 bg-[var(--st-gold-soft)] px-2.5 text-[15px] font-semibold text-[var(--st-gold-text)]">Van to be set</span>
            )}
            <p className="mt-2 flex items-center gap-2 text-[15px] text-zinc-200">
              <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-current text-zinc-400">
                <Icon name="user" size={12} />
              </span>
              <span className="truncate">{ride.noVanYet ? 'The office is choosing your van' : driver}</span>
            </p>
            {ride.returnVan && (
              <p className="mt-1.5 text-[13.5px] text-[var(--st-muted)]">
                Return in <b className="ee-mono font-semibold text-zinc-200">{ride.returnVan}</b>
              </p>
            )}
          </div>
          {ride.driverPhone && (
            <div className="flex shrink-0 gap-3">
              <a href={telHref(ride.driverPhone)} aria-label={`Call ${driver}`} className={circleButton}>
                <Icon name="phone" size={20} />
              </a>
              {whatsapp && (
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" aria-label={`Message ${driver} on WhatsApp`} className={circleButton}>
                  <Icon name="whatsapp" size={21} />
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
            <p className="mt-5 flex min-h-12 items-center justify-center gap-2 rounded-full border border-emerald-400/40 bg-[var(--st-good-soft)] text-[15px] font-semibold text-[var(--st-good-text)]">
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
    <section aria-label="Your van is at the stop" className="st-rise-2 st-arrived relative overflow-hidden rounded-[18px] bg-[var(--st-gold)] p-5 text-[#06080c] sm:p-6">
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
        {over ? 'The driver may leave any moment. Call if you are close.' : `The van waits ${waitMinutes} min. Boarding after that takes 5 points off your score.`}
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
