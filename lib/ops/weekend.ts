import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchMissedRiders } from '@/lib/ops/riding';
import { sendPushToUsers, type PushPayload } from '@/lib/push/send';

/** "Still riding?" is still worth reading hours later. */
const TTL = 12 * 60 * 60;
const GROUP = 100;

/** One message to many students, in groups small enough for one request. */
async function send(service: SupabaseClient, ids: string[], payload: PushPayload) {
  let sent = 0;
  for (let start = 0; start < ids.length; start += GROUP) sent += (await sendPushToUsers(service, ids.slice(start, start + GROUP), payload, TTL)).sent;
  return sent;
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
