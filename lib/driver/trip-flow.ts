import type { TripLeg } from '@/lib/ops/trip-messages';

export type Attendance = 'present' | 'absent' | null;
export type Rider = { id: string; attendance: Attendance };

/**
 * Where the driver is in a trip:
 * - none: no riders assigned for the day.
 * - start: van check and the Start button.
 * - run: one rider at a time.
 * - arrive: everyone handled, drive to campus (or finish drop-offs).
 * - done: the trip is finished.
 */
export type TripStage = 'none' | 'start' | 'run' | 'arrive' | 'done';

/**
 * Morning: a rider is handled once marked present or absent.
 * Evening: riders who were absent in the morning don't ride home, and the
 * rest are handled once dropped off (kept on the phone, see dropKey).
 */
export function isHandled(leg: TripLeg, rider: Rider, dropped: ReadonlySet<string>) {
  if (leg === 'morning') return rider.attendance !== null;
  return rider.attendance === 'absent' || dropped.has(rider.id);
}

/** Riders still to handle on this leg, in pickup order. */
export function remaining(leg: TripLeg, riders: Rider[], dropped: ReadonlySet<string>) {
  return riders.filter((rider) => !isHandled(leg, rider, dropped));
}

/**
 * The rider shown big on the screen: the one the driver chose from the list
 * (if still waiting), else the first one still waiting.
 */
export function currentRider(leg: TripLeg, riders: Rider[], dropped: ReadonlySet<string>, chosen?: string | null) {
  const waiting = remaining(leg, riders, dropped);
  return waiting.find((rider) => rider.id === chosen) ?? waiting[0] ?? null;
}

/** The rider after `afterId` who should be told "you're next", if any. */
export function nextRider(leg: TripLeg, riders: Rider[], dropped: ReadonlySet<string>, afterId: string) {
  const waiting = remaining(leg, riders, dropped).filter((rider) => rider.id !== afterId);
  const index = riders.findIndex((rider) => rider.id === afterId);
  // Prefer the next one in pickup order; wrap to the first still waiting.
  return waiting.find((rider) => riders.indexOf(rider) > index) ?? waiting[0] ?? null;
}

export function tripStage({
  leg,
  riders,
  dropped,
  started,
  finished,
}: {
  leg: TripLeg;
  riders: Rider[];
  dropped: ReadonlySet<string>;
  started: boolean;
  finished: boolean;
}): TripStage {
  if (riders.length === 0) return 'none';
  if (finished) return 'done';
  if (!started) return 'start';
  return remaining(leg, riders, dropped).length ? 'run' : 'arrive';
}

/** Morning trips start in the morning; from noon the evening trip is shown. */
export function legForTime(time: string): TripLeg {
  return time >= '12:00' ? 'evening' : 'morning';
}

/** Phone storage keys, per driver, day and leg. */
export const dropKey = (driverId: string, date: string) => `ee-driver-dropped:${driverId}:${date}`;
export const startKey = (driverId: string, date: string, leg: TripLeg) => `ee-driver-started:${driverId}:${date}:${leg}`;
export const finishKey = (driverId: string, date: string, leg: TripLeg) => `ee-driver-finished:${driverId}:${date}:${leg}`;

export function parseIdList(raw: string | null): string[] {
  try {
    const value = JSON.parse(raw ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** "Ayesha Khan" → "Ayesha". */
export const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || 'Student';

/** "07:10:00" → "7:10". */
export function shortTime(value: string | null | undefined) {
  if (!value) return null;
  const [h, m] = value.split(':');
  const hour = Number(h);
  if (Number.isNaN(hour) || !m) return null;
  return `${hour % 12 || 12}:${m}`;
}

/** Pakistani numbers for a tel: link ("0300 1234567" → "+923001234567"). */
export function telHref(phone: string | null | undefined) {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.startsWith('92')) return `tel:+${digits}`;
  if (digits.startsWith('0')) return `tel:+92${digits.slice(1)}`;
  return `tel:+92${digits}`;
}
