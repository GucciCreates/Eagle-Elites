import type { ProblemType, TripKind, TripLeg } from '@/lib/ops/trip-messages';

export type LiveEvent = { leg: TripLeg; kind: TripKind; problem_type: ProblemType | null; created_at: string; resolved_at: string | null };

/**
 * What a student's trip card shows:
 * - waiting: nothing from the driver yet.
 * - left: the van has started (morning: left for pickups, evening: left campus).
 * - near: about 10 minutes away.
 * - onboard: the driver ticked the student as picked up (morning only).
 * - done: the van reached campus (morning) or finished drop-offs (evening).
 */
export type LiveStage = 'waiting' | 'left' | 'near' | 'onboard' | 'done';

export type LiveTrip = {
  leg: TripLeg;
  stage: LiveStage;
  /** Position of the van on the track, 0–100. */
  progress: number;
  /** An unresolved problem the driver reported for this leg. */
  problem: ProblemType | null;
  /** When the latest update for this leg came in. */
  updatedAt: string | null;
  /** Words for this stage when the usual ones don't fit (runs). */
  text?: string;
};

const PROGRESS: Record<LiveStage, number> = { waiting: 4, left: 38, near: 72, onboard: 100, done: 100 };

/** The driver has started a trip and hasn't finished it yet. */
export function isVanMoving(events: LiveEvent[]): boolean {
  return (['morning', 'evening'] as const).some((leg) => {
    const trip = events.filter((event) => event.leg === leg);
    return trip.length > 0 && !trip.some((event) => event.kind === 'arrived');
  });
}

/** A morning trip still counts as running this long after the driver's last update. */
const MORNING_RUNNING_MS = 3 * 3_600_000;

/**
 * Morning until the morning trip is done or noon, then the return trip. A
 * morning van still on the road after noon stays on screen until it arrives.
 */
export function activeLeg(events: LiveEvent[], now: string, hasReturn: boolean, nowMs = Date.now()): TripLeg {
  if (!hasReturn) return 'morning';
  const morning = events.filter((event) => event.leg === 'morning');
  const morningDone = morning.some((event) => event.kind === 'arrived');
  const eveningStarted = events.some((event) => event.leg === 'evening');
  if (morningDone || eveningStarted) return 'evening';
  const running = morning.some((event) => nowMs - new Date(event.created_at).getTime() < MORNING_RUNNING_MS);
  return now < '12:00' || running ? 'morning' : 'evening';
}

export function liveTrip({
  events,
  leg,
  attendance,
}: {
  events: LiveEvent[];
  leg: TripLeg;
  attendance: 'present' | 'absent' | null;
}): LiveTrip {
  const mine = events
    .filter((event) => event.leg === leg)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const has = (kind: TripKind) => mine.some((event) => event.kind === kind);

  let stage: LiveStage = 'waiting';
  if (has('arrived')) stage = 'done';
  else if (leg === 'morning' && attendance === 'present') stage = 'onboard';
  else if (has('arriving')) stage = 'near';
  else if (has('on_the_way')) stage = 'left';

  const open = [...mine].reverse().find((event) => event.kind === 'problem' && !event.resolved_at);
  const latest = mine[mine.length - 1];
  return {
    leg,
    stage,
    progress: PROGRESS[stage],
    problem: stage === 'done' ? null : open?.problem_type ?? (open ? 'other' : null),
    updatedAt: latest?.created_at ?? null,
  };
}

export const STAGE_TEXT: Record<TripLeg, Record<LiveStage, string>> = {
  morning: {
    waiting: 'Not started yet',
    left: 'Van is on the way',
    near: 'About 10 minutes away',
    onboard: 'You are on board',
    done: 'Reached campus',
  },
  evening: {
    waiting: 'Return trip not started',
    left: 'Van has left campus',
    near: 'Van reaching campus soon',
    onboard: 'You are on board',
    done: 'Return trip finished',
  },
};

/** The leg a student can rate now, if any: finished, ridden, not yet rated. */
export function rateableLeg({
  events,
  now,
  attendance,
  rated,
  nowMs = Date.now(),
}: {
  events: LiveEvent[];
  now: string;
  attendance: 'present' | 'absent' | null;
  rated: TripLeg[];
  nowMs?: number;
}): TripLeg | null {
  if (attendance === 'absent') return null;
  const finished = (leg: TripLeg) => events.some((event) => event.leg === leg && event.kind === 'arrived');
  if (finished('evening') && !rated.includes('evening')) return 'evening';
  // Past noon the morning ride counts as over, unless the van is still on the road.
  const morningOver = finished('morning') || (attendance === 'present' && activeLeg(events, now, true, nowMs) === 'evening');
  if (morningOver && !rated.includes('morning')) return 'morning';
  return null;
}

/** Ride rating issue chips, matching the database check. */
export const RIDE_ISSUES = [
  { key: 'late', label: 'Late' },
  { key: 'driving', label: 'Unsafe driving' },
  { key: 'behaviour', label: 'Driver behaviour' },
  { key: 'van', label: 'Van condition' },
  { key: 'crowded', label: 'Overcrowded' },
  { key: 'other', label: 'Something else' },
] as const;
export type RideIssue = (typeof RIDE_ISSUES)[number]['key'];

/** First of the month for a Pakistan date: "2026-12-14" → "2026-12-01". */
export const monthStart = (isoDate: string) => `${isoDate.slice(0, 7)}-01`;

/** "2026-12-01" → "December 2026". */
export function monthLabel(isoMonth: string) {
  return new Date(`${isoMonth.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Inclusive days between two ISO dates. */
export function daysBetween(start: string, end: string) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

/** "Initials" for the avatar: "Ayesha Khan" → "AK". */
export function initials(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? 'S') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Minutes since midnight in Pakistan, with seconds as a fraction. */
export function pakistanMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(date);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
  return (part('hour') % 24) * 60 + part('minute') + part('second') / 60;
}

/** "07:15:00" → 435; null when it can't be read. */
export function clockMinutes(clock: string | null | undefined) {
  const match = /^(\d{1,2}):(\d{2})/.exec(clock ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

const spell = (minutes: number) => {
  const whole = Math.max(1, Math.ceil(minutes));
  if (whole < 60) return `${whole} min`;
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

/**
 * The van's wait at this rider's stop, once the driver taps "I'm here":
 * seconds left (0 once over) and how much of the wait is used (0 to 1).
 * Null when there is no arrival time or it can't be read.
 */
export function stopWait(arrivedAt: string | null, nowMs: number, waitMinutes: number): { left: number; used: number } | null {
  if (!arrivedAt) return null;
  const start = Date.parse(arrivedAt);
  if (Number.isNaN(start)) return null;
  const total = Math.max(waitMinutes, 1) * 60_000;
  const leftMs = Math.min(Math.max(start + total - nowMs, 0), total);
  return { left: Math.ceil(leftMs / 1000), used: 1 - leftMs / total };
}

/** "3:05" from seconds. */
export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export type Countdown = { tone: 'muted' | 'gold' | 'bad'; text: string; urgent: boolean };

/**
 * The morning countdown on the trip card. Once the driver taps "I'm here"
 * it matches the driver's wait timer (arrival + wait minutes), so both
 * phones show the same time left.
 */
export function pickupCountdown({
  leg,
  stage,
  pickupMinutes,
  nowMinutes,
  arrivedAt,
  nowMs,
  waitMinutes,
}: {
  leg: TripLeg;
  stage: LiveStage;
  pickupMinutes: number | null;
  nowMinutes: number;
  arrivedAt: string | null;
  nowMs: number;
  waitMinutes: number;
}): Countdown | null {
  if (leg !== 'morning' || stage === 'onboard' || stage === 'done') return null;
  if (arrivedAt) {
    const left = Date.parse(arrivedAt) + waitMinutes * 60_000 - nowMs;
    if (Number.isNaN(left)) return null;
    if (left <= 0) return { tone: 'bad', text: 'Van is at your stop. Go now', urgent: true };
    const seconds = Math.ceil(left / 1000);
    return { tone: 'bad', text: `Van is at your stop · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} left`, urgent: true };
  }
  if (stage === 'near') return { tone: 'gold', text: 'Van arriving · about 10 min', urgent: true };
  if (pickupMinutes == null) return null;
  const diff = pickupMinutes - nowMinutes;
  if (diff > 180 || diff < -30) return null;
  if (diff <= 0) return { tone: 'gold', text: 'Pickup time. Be at your stop', urgent: true };
  if (diff <= 15) return { tone: 'gold', text: `Leave now · pickup in ${spell(diff)}`, urgent: true };
  return { tone: 'muted', text: `Pickup in ${spell(diff)}`, urgent: false };
}
