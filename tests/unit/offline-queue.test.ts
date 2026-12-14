import { describe, expect, it } from 'vitest';
import { addOp, applyOps, MAX_TRIES, parseOps, pruneOps, sendOps, unsent, type DriverOp, type SendResult } from '@/lib/ops/offline-queue';
import type { Shift } from '@/lib/driver/trip-flow';
import { failText, looksOffline } from '@/lib/offline';

const day = '2026-12-14';
let n = 0;
const op = (value: object): DriverOp => ({ id: `op${(n += 1)}`, date: day, at: `2026-12-14T02:0${n % 10}:00Z`, shiftId: 't1', source: 'run', leg: 'morning', ...value }) as DriverOp;
const tick = (riders: string[], status: string, more = {}) => op({ kind: 'status', riders, status, ...more });

describe('driver taps', () => {
  it('a newer tick replaces one that has not been sent, unless it is on its way', () => {
    const board = tick(['a', 'b'], 'boarded');
    const undo = tick(['a'], 'booked');
    expect(addOp([board], undo).map((item) => [(item as { riders: string[] }).riders.join(), (item as { status: string }).status])).toEqual([['b', 'boarded'], ['a', 'booked']]);
    expect(addOp([board], undo, board.id)).toHaveLength(2);
    expect(addOp([tick(['a'], 'missed')], undo)).toEqual([undo]);
    expect(addOp([op({ kind: 'arrive', riders: ['a'] })], undo)).toHaveLength(2);
  });

  it('an absent tap waits on the phone, a second tap clears it, and saving settles it', () => {
    const away = (riders: string[], absent = true) => op({ kind: 'absent', riders, absent, local: true });
    const list = addOp(addOp([], away(['a'])), away(['b']));
    expect(unsent(list)).toEqual([]);
    expect(addOp(list, away(['a'], false)).map((item) => (item as { riders: string[] }).riders)).toEqual([['b']]);
    const missed = tick(['a', 'b'], 'missed');
    expect(addOp(list, missed)).toEqual([missed]);
    // Tapping again later never drops a saved tick that is still waiting to go out.
    expect(addOp([missed], away(['a'])).map((item) => item.kind)).toEqual(['status', 'absent']);
  });

  it('reads back only well-formed taps, and drops days the server has closed', () => {
    const board = tick(['a'], 'boarded');
    expect(parseOps(JSON.stringify([board, { id: 1 }, null]))).toEqual([board]);
    expect(parseOps('not json')).toEqual([]);
    const ops = [tick(['a'], 'boarded', { date: '2026-12-12' }), tick(['a'], 'boarded', { date: '2026-12-13' }), tick(['a'], 'boarded', { date: '2026-12-13', local: true }), board];
    expect(pruneOps(ops, day, '2026-12-13')).toEqual([ops[1], board]);
  });

  it('shows the taps on top of what the server last said', () => {
    const rider = { id: 'a', studentId: 's', name: 'A', phone: null, stopKey: 'x', campusKey: 'c', time: null, confirmed: true, walkOn: false, status: 'booked', arrivedAt: null, droppedAt: null } as const;
    const shift = { id: 't1', startedAt: null, finishedAt: null, passed: [], riders: [rider] } as unknown as Shift;
    const [away] = applyOps([shift], [op({ kind: 'absent', riders: ['a'], absent: true, local: true })]);
    expect(away.riders[0]).toMatchObject({ status: 'booked', absent: true });
    expect(applyOps([away], [tick(['a'], 'missed')])[0].riders[0]).toMatchObject({ status: 'missed', absent: false });
    const [after] = applyOps([shift], [op({ kind: 'event', event: 'on_the_way' }), op({ kind: 'arrive', riders: ['a'] }), tick(['a'], 'boarded'), op({ kind: 'drop', riders: ['a'] }), op({ kind: 'event', event: 'campus', campusKey: 'c' })]);
    expect(after.startedAt).not.toBeNull();
    expect(after.passed).toEqual(['c']);
    expect(after.riders[0]).toMatchObject({ status: 'boarded' });
    expect(after.riders[0].droppedAt).not.toBeNull();
    // Back to "not boarded": they can't have got off either.
    expect(applyOps([after], [tick(['a'], 'missed')])[0].riders[0]).toMatchObject({ status: 'missed', droppedAt: null });
  });
});

describe('sending', () => {
  const run = async (ops: DriverOp[], answer: (item: DriverOp) => { result: SendResult; offline?: boolean }) => {
    let list = ops;
    const log: string[] = [];
    await sendOps({ read: () => list, write: (next) => (list = next), send: async (item) => answer(item), onSending: () => undefined, onDone: (item, result) => log.push(`${item.kind}:${result}`) });
    return { left: list, log };
  };

  it('sends in order and keeps what only this phone needs', async () => {
    const { left, log } = await run([op({ kind: 'arrive', riders: ['a'] }), tick(['a'], 'boarded'), tick(['z'], 'boarded', { local: true })], () => ({ result: 'sent' }));
    expect(log).toEqual(['arrive:sent', 'status:sent']);
    expect(unsent(left)).toEqual([]);
    expect(left).toHaveLength(1);
  });

  it('no signal: everything stays, in order', async () => {
    const ops = [op({ kind: 'event', event: 'on_the_way' }), tick(['a'], 'boarded'), tick(['b'], 'missed')];
    const { left } = await run(ops, () => ({ result: 'later', offline: true }));
    expect(left.map((item) => item.id)).toEqual(ops.map((item) => item.id));
  });

  it('a trip update that can’t go does not hold up the ticks', async () => {
    const { left, log } = await run([op({ kind: 'event', event: 'on_the_way' }), tick(['a'], 'boarded')], (item) => ({ result: item.kind === 'event' ? 'later' : 'sent' }));
    expect(log).toEqual(['status:sent']);
    expect(left.map((item) => item.kind)).toEqual(['event']);
  });

  it('a refused tick is dropped and reported, so the rest still go', async () => {
    const { left, log } = await run([tick(['a'], 'boarded'), tick(['b'], 'boarded')], (item) => ({ result: 'riders' in item && item.riders[0] === 'a' ? 'refused' : 'sent' }));
    expect(log).toEqual(['status:refused', 'status:sent']);
    expect(left).toEqual([]);
  });

  it('gives up on a tick the server keeps failing on, never on one without signal', async () => {
    const worn = tick(['a'], 'boarded', { tries: MAX_TRIES - 1 });
    expect((await run([worn], () => ({ result: 'later' }))).log).toEqual(['status:refused']);
    expect((await run([worn], () => ({ result: 'later', offline: true }))).left).toHaveLength(1);
  });
});

describe('offline wording', () => {
  it('spots a dropped connection in each browser', () => {
    for (const message of ['TypeError: Failed to fetch', 'TypeError: Load failed', 'TypeError: NetworkError when attempting to fetch resource.']) {
      expect(looksOffline(message)).toBe(true);
    }
    expect(looksOffline('duplicate key value violates unique constraint')).toBe(false);
  });

  it('says what did not save, and why', () => {
    expect(failText('Couldn’t add the route', 'TypeError: Failed to fetch')).toBe('Couldn’t add the route. No connection. Check your internet and try again.');
    expect(failText('Couldn’t add the route', 'duplicate key')).toBe('Couldn’t add the route: duplicate key');
  });
});

describe('plainError', () => {
  it('rewrites only dropped-connection errors', async () => {
    const { plainError } = await import('@/lib/offline');
    expect(plainError('Could not update driver: TypeError: Failed to fetch')).toBe('Could not update driver. No connection. Check your internet and try again.');
    expect(plainError('Could not update driver: permission denied')).toBe('Could not update driver: permission denied');
  });
});
