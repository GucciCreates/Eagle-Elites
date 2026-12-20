import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, weekdayOf } from '@/lib/date/pakistan';
import { fetchMissedRiders, fetchWeek } from '@/lib/ops/riding';
import { pushConfig, sendPushToUsers, type PushPayload } from '@/lib/push/send';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, formatClock } from '@/lib/settings/operations';
import { nextWeekText } from '@/lib/student/bookings';

/** A reminder about next week is still worth reading hours later. */
const TTL = 12 * 60 * 60;
const GROUP = 100;

/** One message to many students, in groups small enough for one request. */
async function send(service: SupabaseClient, ids: string[], payload: PushPayload) {
  let sent = 0;
  for (let start = 0; start < ids.length; start += GROUP) sent += (await sendPushToUsers(service, ids.slice(start, start + GROUP), payload, TTL)).sent;
  return sent;
}

/**
 * Saturday: next week's rides to everyone who has some. Sunday: a nudge to
 * students with nothing booked. Students who are paused, on a break or past
 * their semester get neither. Each student gets one of each a week, however
 * often this runs.
 */
export async function sendWeekendReminders(service: SupabaseClient, today: string) {
  const weekday = weekdayOf(today);
  if (weekday !== 'Saturday' && weekday !== 'Sunday') return { skipped: 'not the weekend' };
  if (!pushConfig()) return { skipped: 'phone alerts are not set up' };
  const monday = addDays(today, weekday === 'Saturday' ? 2 : 1);
  const { data: riders, error } = await fetchWeek(service, monday);
  if (error) throw new Error(error);

  const kind = weekday === 'Saturday' ? 'next_week' : 'not_booked';
  const due = riders.filter((rider) => rider.state === (kind === 'next_week' ? 'booked' : 'empty'));
  if (!due.length) return { kind, due: 0, sent: 0 };

  // Written down before sending: a second run finds them here and stays quiet.
  const logged = await service
    .from('ride_reminders')
    .upsert(due.map((rider) => ({ student_id: rider.id, week_start: monday, kind })), { onConflict: 'student_id,week_start,kind', ignoreDuplicates: true })
    .select('student_id');
  if (logged.error) throw new Error(logged.error.message);
  const fresh = new Set((logged.data ?? []).map((row) => row.student_id as string));

  const texts = new Map<string, string[]>();
  const add = (text: string, id: string) => texts.set(text, [...(texts.get(text) ?? []), id]);
  if (kind === 'next_week') {
    for (const rider of due) if (fresh.has(rider.id)) add(`${nextWeekText(rider.rides, rider.last_ride, monday)} Tap to change anything.`, rider.id);
  } else {
    const [settings, holiday, away, later] = await Promise.all([
      fetchOperationsSettings(service),
      service.from('holidays').select('date').eq('date', monday).limit(1),
      service.rpc('students_on_break', { p_date: monday }),
      service.from('profiles').select('id').gt('fee_start_date', monday).limit(1000),
    ]);
    // Nothing closes tonight for someone who doesn't ride on Monday.
    const noMonday = new Set([...((away.data ?? []) as string[]), ...((later.data ?? []) as { id: string }[]).map((row) => row.id)]);
    const closes = formatClock((settings ?? DEFAULT_OPERATIONS_SETTINGS).pickup_cutoff);
    for (const rider of due) {
      if (!fresh.has(rider.id)) continue;
      add(holiday.data?.length || noMonday.has(rider.id) ? 'No rides booked for next week. Tap to book.' : `No rides booked for next week. Monday closes at ${closes} tonight.`, rider.id);
    }
  }
  let sent = 0;
  for (const [body, ids] of texts) sent += await send(service, ids, { title: kind === 'next_week' ? 'Your rides next week' : 'Book next week’s rides', body, url: '/dashboard?tab=book', tag: `week-${monday}` });
  return { kind, due: due.length, reminded: fresh.size, sent };
}

/** "Still riding?", once each time a student misses three booked days in a row. */
export async function askStillRiding(service: SupabaseClient, today: string) {
  const { data, error } = await fetchMissedRiders(service);
  // Before the database update there is nobody to ask.
  if (error) return { skipped: 'missed riders not available' };
  const ids = data.filter((rider) => rider.ask).map((rider) => rider.id);
  if (!ids.length) return { asked: 0, sent: 0 };
  const saved = await service.from('ride_checks').upsert(ids.map((id) => ({ student_id: id, asked_on: today })), { onConflict: 'student_id' });
  if (saved.error) throw new Error(saved.error.message);
  const sent = await send(service, ids, { title: 'Still riding?', body: 'You missed your last booked days. Open the app and tell us if you still need your seat.', url: '/dashboard', tag: 'still-riding' });
  return { asked: ids.length, sent };
}
