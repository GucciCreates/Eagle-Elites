import type { RiderStatus, Shift, VanCheck } from '@/lib/driver/trip-flow';
import type { TripLeg } from '@/lib/ops/trip-messages';

/**
 * Everything a driver taps goes into this list on the phone first, then to the
 * server in the same order. Without signal it simply waits. Each tap keeps the
 * time it was made, so a late one still counts from when it happened.
 */
type Base = {
  id: string;
  /** Pakistan date of the tap. */
  date: string;
  /** When it was tapped (ISO). */
  at: string;
  /** Only this phone keeps it (the return list on a day without runs). */
  local?: boolean;
  tries?: number;
};
type OnShift = { shiftId: string; source: Shift['source']; leg: TripLeg };
export type DriverOp = Base &
  (
    | (OnShift & { kind: 'status'; riders: string[]; status: Exclude<RiderStatus, 'skipped'>;
        /** When they got on, if that was before the tap: the van's arrival. */
        boardedAt?: string })
    /** "Absent" tapped but the van is still at the stop: kept on this phone until it leaves. */
    | (OnShift & { kind: 'absent'; riders: string[]; absent: boolean; local: true })
    | (OnShift & { kind: 'arrive'; riders: string[] })
    /** No longer tapped (the return has no drop-off taps), but a phone may still hold some to send. */
    | (OnShift & { kind: 'drop'; riders: string[]; undo?: boolean })
    | (OnShift & { kind: 'event'; event: 'on_the_way' | 'campus' | 'arrived'; campusKey?: string })
    /** Students counted inside before leaving. */
    | (OnShift & { kind: 'count'; count: number })
    | { kind: 'check'; check: VanCheck; coasterId: string | null }
  );

export const queueKey = (driverId: string) => `ee-driver-taps:${driverId}`;

export function parseOps(raw: string | null): DriverOp[] {
  try {
    const value = JSON.parse(raw ?? '[]');
    return Array.isArray(value) ? value.filter((op) => op && typeof op.id === 'string' && typeof op.date === 'string' && typeof op.at === 'string' && typeof op.kind === 'string') : [];
  } catch {
    return [];
  }
}

/** The server takes late taps until the end of the next day; older ones are done. */
export function pruneOps(ops: DriverOp[], today: string, yesterday: string) {
  return ops.filter((op) => (op.local ? op.date === today : op.date >= yesterday));
}

/**
 * Adds a tap. A newer tick for the same rider replaces one that hasn't been
 * sent yet; `sending` is the one on its way, which can't be taken back.
 */
export function addOp(ops: DriverOp[], op: DriverOp, sending: string | null = null): DriverOp[] {
  if (op.kind === 'check') return [...ops.filter((old) => old.kind !== 'check' || old.date !== op.date || old.id === sending), op];
  if (op.kind === 'count') return [...ops.filter((old) => old.kind !== 'count' || old.shiftId !== op.shiftId || old.date !== op.date || old.id === sending), op];
  if (op.kind !== 'status' && op.kind !== 'absent') return [...ops, op];
  const kept = ops.flatMap((old): DriverOp[] => {
    // Saving a rider settles their "Absent" tap; the tap never takes back what is saved.
    if ((old.kind !== 'absent' && (old.kind !== 'status' || op.kind === 'absent')) || old.shiftId !== op.shiftId || old.date !== op.date || old.id === sending) return [old];
    const riders = old.riders.filter((rider) => !op.riders.includes(rider));
    return riders.length ? [{ ...old, riders }] : [];
  });
  // Back to present is how everyone starts: nothing to remember.
  return op.kind === 'absent' && !op.absent ? kept : [...kept, op];
}

export const unsent = (ops: DriverOp[]) => ops.filter((op) => !op.local);

/** Ticks and trip updates travel separately, so one stuck message never holds up the other. */
export const lane = (op: DriverOp) => (op.kind === 'event' ? 'event' : 'tick');

/** The shifts as the driver should see them: the server's copy plus these taps. */
export function applyOps(shifts: Shift[], ops: DriverOp[]): Shift[] {
  return ops.reduce(
    (list, op) =>
      op.kind === 'check'
        ? list
        : list.map((shift) => {
            if (shift.id !== op.shiftId) return shift;
            if (op.kind === 'event') {
              if (op.event === 'on_the_way') return { ...shift, startedAt: shift.startedAt ?? op.at };
              if (op.event === 'arrived') return { ...shift, finishedAt: op.at };
              return op.campusKey && !shift.passed.includes(op.campusKey) ? { ...shift, passed: [...shift.passed, op.campusKey] } : shift;
            }
            if (op.kind === 'count') return { ...shift, headcount: op.count };
            const riders = shift.riders.map((rider) => {
              if (!op.riders.includes(rider.id)) return rider;
              if (op.kind === 'absent') return rider.status === 'booked' ? { ...rider, absent: op.absent } : rider;
              if (op.kind === 'arrive') return { ...rider, arrivedAt: rider.arrivedAt ?? op.at };
              if (op.kind === 'drop') return rider.status === 'boarded' ? { ...rider, droppedAt: op.undo ? null : op.at } : rider;
              return { ...rider, status: op.status, absent: false, droppedAt: op.status === 'boarded' ? rider.droppedAt : null };
            });
            return { ...shift, riders };
          }),
    shifts,
  );
}

export type SendResult = 'sent' | 'refused' | 'later';

/** After this many server errors in a row, a tick is given up on (and the driver told). */
export const MAX_TRIES = 8;

/**
 * Sends what it can, oldest first, and reports each result. Stops a lane at
 * its first "later" so the order is kept. `read`/`write` see the live list, so
 * taps made while this runs are picked up too.
 */
export async function sendOps({
  read,
  write,
  send,
  onSending,
  onDone,
}: {
  read: () => DriverOp[];
  write: (ops: DriverOp[]) => void;
  send: (op: DriverOp) => Promise<{ result: SendResult; offline?: boolean }>;
  onSending: (id: string | null) => void;
  onDone: (op: DriverOp, result: 'sent' | 'refused') => void;
}) {
  const blocked = new Set<string>();
  for (;;) {
    const op = unsent(read()).find((item) => !blocked.has(lane(item)));
    if (!op) return;
    onSending(op.id);
    const { result, offline } = await send(op).catch(() => ({ result: 'later' as const, offline: true }));
    onSending(null);
    if (result === 'later') {
      const tries = (op.tries ?? 0) + (offline ? 0 : 1);
      if (op.kind !== 'event' && tries >= MAX_TRIES) {
        write(read().filter((item) => item.id !== op.id));
        onDone(op, 'refused');
        continue;
      }
      write(read().map((item) => (item.id === op.id ? { ...item, tries } : item)));
      blocked.add(lane(op));
      continue;
    }
    write(read().filter((item) => item.id !== op.id));
    onDone(op, result);
  }
}
