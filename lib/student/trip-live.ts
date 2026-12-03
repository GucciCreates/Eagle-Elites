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
};

const PROGRESS: Record<LiveStage, number> = { waiting: 4, left: 38, near: 72, onboard: 100, done: 100 };

/** Morning until the morning trip is done or noon, then the return trip. */
export function activeLeg(events: LiveEvent[], now: string, hasReturn: boolean): TripLeg {
  if (!hasReturn) return 'morning';
  const morningDone = events.some((event) => event.leg === 'morning' && event.kind === 'arrived');
  const eveningStarted = events.some((event) => event.leg === 'evening');
  return morningDone || eveningStarted || now >= '12:00' ? 'evening' : 'morning';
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
}: {
  events: LiveEvent[];
  now: string;
  attendance: 'present' | 'absent' | null;
  rated: TripLeg[];
}): TripLeg | null {
  if (attendance === 'absent') return null;
  const finished = (leg: TripLeg) => events.some((event) => event.leg === leg && event.kind === 'arrived');
  if (finished('evening') && !rated.includes('evening')) return 'evening';
  if ((finished('morning') || (attendance === 'present' && now >= '12:00')) && !rated.includes('morning')) return 'morning';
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
