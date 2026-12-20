import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchMissedRiders, fullRunText, missedText, notBookedWeek } from '@/lib/ops/riding';
import { askStillRiding, sendWeekendReminders } from '@/lib/ops/weekend';

const push = vi.hoisted(() => ({ on: true, sent: [] as { ids: string[]; body: string; url?: string; ttl: number }[] }));
vi.mock('@/lib/push/send', () => ({
  pushConfig: () => (push.on ? {} : null),
  sendPushToUsers: async (_service: unknown, ids: string[], payload: { body: string; url?: string }, ttl: number) => {
    push.sent.push({ ids, body: payload.body, url: payload.url, ttl });
    return { sent: ids.length };
  },
}));

/** Saves reminders like the table does: one per student, week and kind. */
function fakeService({ rpc = {}, tables = {} }: { rpc?: Record<string, unknown>; tables?: Record<string, unknown[]> }) {
  const reminded = new Set<string>();
  const upserts: { table: string; rows: Record<string, unknown>[] }[] = [];
  const from = (table: string) => {
    let data: unknown = tables[table] ?? [];
    const builder: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve({ data, error: null }).then(done), maybeSingle: async () => ({ data: null, error: null }) };
    for (const name of ['select', 'eq', 'gt', 'in', 'limit']) builder[name] = () => builder;
    builder.upsert = (rows: Record<string, unknown>[]) => {
      upserts.push({ table, rows });
      if (table === 'ride_reminders') {
        const key = (row: Record<string, unknown>) => `${row.student_id} ${row.week_start} ${row.kind}`;
        data = rows.filter((row) => !reminded.has(key(row)));
        rows.forEach((row) => reminded.add(key(row)));
      }
      return builder;
    };
    return builder;
  };
  const call = async (name: string, args?: unknown) => {
    asked.push({ name, args });
    return name in rpc ? { data: rpc[name], error: null } : { data: null, error: { message: 'Could not find the function' } };
  };
  const asked: { name: string; args?: unknown }[] = [];
  return { service: { from, rpc: call } as unknown as SupabaseClient, upserts, asked };
}

const rider = (id: string, state: string, dates: string[] = [], last_ride: string | null = null) => ({ id, name: id, phone: null, university: 'NUST', state, rides: dates.map((date) => ({ date, morning: '07:10:00', evening: '15:30:00' })), last_ride });
const WEEK = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
const SATURDAY = '2026-12-12';
const SUNDAY = '2026-12-13';

beforeEach(() => {
  push.on = true;
  push.sent = [];
});

describe('weekend reminders', () => {
  const week_outlook = [rider('ali', 'booked', WEEK, '2027-01-20'), rider('bano', 'booked', WEEK, '2027-01-20'), rider('cem', 'booked', WEEK.slice(0, 3), '2026-12-16'), rider('dua', 'empty'), rider('eman', 'empty'), rider('away', 'away')];

  it('tells everyone riding on Saturday, once, with their own days', async () => {
    const { service, asked } = fakeService({ rpc: { week_outlook } });
    expect(await sendWeekendReminders(service, SATURDAY)).toEqual({ kind: 'next_week', due: 3, reminded: 3, sent: 3 });
    expect(asked[0]).toEqual({ name: 'week_outlook', args: { p_week: '2026-12-14' } });
    expect(push.sent.map(({ ids, body, url }) => [ids, body, url])).toEqual([
      [['ali', 'bano'], 'Mon to Fri 7:10 AM. Tap to change anything.', '/dashboard?tab=book'],
      [['cem'], 'Mon to Wed 7:10 AM, Thu, Fri off. Your booking ends on Wed 16 Dec. Tap to change anything.', '/dashboard?tab=book'],
    ]);
    // Run again the same day: nobody hears twice.
    push.sent = [];
    expect(await sendWeekendReminders(service, SATURDAY)).toMatchObject({ reminded: 0, sent: 0 });
    expect(push.sent).toEqual([]);
  });

  it('reminds only students with nothing booked on Sunday, and never those who are away', async () => {
    const { service } = fakeService({ rpc: { week_outlook, students_on_break: ['eman'] } });
    await sendWeekendReminders(service, SUNDAY);
    expect(push.sent.map(({ ids, body }) => [ids, body])).toEqual([
      [['dua'], 'No rides booked for next week. Monday closes at 9:00 PM tonight.'],
      [['eman'], 'No rides booked for next week. Tap to book.'],
    ]);
  });

  it('doesn’t rush anyone when Monday is a holiday', async () => {
    const { service } = fakeService({ rpc: { week_outlook, students_on_break: [] }, tables: { holidays: [{ date: '2026-12-14' }] } });
    await sendWeekendReminders(service, SUNDAY);
    expect(push.sent.map(({ body }) => body)).toEqual(['No rides booked for next week. Tap to book.']);
  });

  it('stays quiet on weekdays, without phone alerts, and reports a database that isn’t ready', async () => {
    const { service, upserts } = fakeService({ rpc: { week_outlook } });
    expect(await sendWeekendReminders(service, '2026-12-14')).toEqual({ skipped: 'not the weekend' });
    push.on = false;
    expect(await sendWeekendReminders(service, SATURDAY)).toEqual({ skipped: 'phone alerts are not set up' });
    expect(upserts).toEqual([]);
    push.on = true;
    await expect(sendWeekendReminders(fakeService({}).service, SATURDAY)).rejects.toThrow('Could not find the function');
  });
});

describe('students who book and don’t come', () => {
  const missed = (id: string, ask: boolean) => ({ id, name: id, phone: null, university: null, streak: 3, absent: 3, recorded: 5, last_rode: null, ahead: 4, answer: null, answered_on: null, ask });

  it('asks each of them once, and writes it down first', async () => {
    const { service, upserts } = fakeService({ rpc: { missed_riders: [missed('ali', true), missed('bano', false)] } });
    expect(await askStillRiding(service, '2026-12-14')).toEqual({ asked: 1, sent: 1 });
    expect(upserts).toEqual([{ table: 'ride_checks', rows: [{ student_id: 'ali', asked_on: '2026-12-14' }] }]);
    expect(push.sent[0].ids).toEqual(['ali']);
  });

  it('does nothing before the database update', async () => {
    const { service } = fakeService({});
    expect(await askStillRiding(service, '2026-12-14')).toEqual({ skipped: 'missed riders not available' });
    expect(await fetchMissedRiders(service)).toEqual({ data: [], error: 'Could not find the function' });
  });

  it('says it plainly', () => {
    expect(missedText({ streak: 4, absent: 4, recorded: 9 })).toBe('Missed the last 4 booked days');
    expect(missedText({ streak: 1, absent: 5, recorded: 9 })).toBe('Missed 5 of 9 booked days');
    expect(fullRunText({ date: '2026-12-14', time: '07:10:00', booked: 34, seats: 28 })).toBe('Monday 7:10 AM: 34 booked, 28 seats');
  });
});

describe('when the office sees who hasn’t booked', () => {
  it('from Sunday’s cutoff to the end of Monday', () => {
    expect(notBookedWeek(SATURDAY, '22:00', '21:00')).toBeNull();
    expect(notBookedWeek(SUNDAY, '20:59', '21:00')).toBeNull();
    expect(notBookedWeek(SUNDAY, '21:00', '21:00')).toBe('2026-12-14');
    expect(notBookedWeek('2026-12-14', '08:00', '21:00')).toBe('2026-12-14');
    expect(notBookedWeek('2026-12-15', '08:00', '21:00')).toBeNull();
  });
});
