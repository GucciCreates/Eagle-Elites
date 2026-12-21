import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from '@/lib/date/pakistan';
import { monthScore, pointsLost, type Strike, type StrikeKind } from '@/lib/punctuality';
import { sendToRecipients, type Recipient } from '@/lib/whatsapp/send';
import { exitReasonOf } from '@/lib/insights';
import { dailySummary, eveningWarning, scoreNotice, weeklyDigest } from './nightly-messages';
import { isMissingSchema } from './publish-plan';
import { fetchMissedRiders } from './riding';
import { loadRunDay } from '@/lib/runs/day';
import { enqueueForStaff, type StaffRole } from '@/lib/reminders/queue';

type Profile = { id: string; full_name: string | null; phone: string | null; whatsapp_opt_in: boolean | null };
type NewStrike = Pick<Strike, 'id' | 'student_id' | 'strike_date' | 'kind' | 'points' | 'status'> & { profiles: Profile | Profile[] | null };

const one = <T,>(value: T | T[] | null) => (Array.isArray(value) ? (value[0] ?? null) : value);

/**
 * Sends each student one private WhatsApp about points lost since the last
 * run (students only, never parents), then marks them notified so nobody
 * hears about the same thing twice. Free emergency cancels (0 points) and
 * ones already forgiven are not messaged.
 */
export async function sendScoreNotices(service: SupabaseClient, today: string) {
  const { data, error } = await service
    .from('student_strikes')
    .select('id, student_id, strike_date, kind, points, status, profiles(id, full_name, phone, whatsapp_opt_in)')
    .is('notified_at', null)
    .gte('strike_date', addDays(today, -7))
    .limit(1000);
  if (error) {
    if (isMissingSchema(error)) return { skipped: 'strikes table missing' } as const;
    throw new Error(error.message);
  }
  const fresh = (data ?? []) as unknown as NewStrike[];
  if (!fresh.length) return { students: 0, sent: 0, failed: 0, skipped: 0 };

  const toMessage = fresh.filter((strike) => strike.status === 'active' && Number(strike.points) > 0);
  const studentIds = [...new Set(toMessage.map((strike) => strike.student_id))];

  // Each student's rows since last month began: the note gives the score of the month it happened in.
  const { data: history } = studentIds.length
    ? await service.from('student_strikes').select('student_id, strike_date, points, status').in('student_id', studentIds).gte('strike_date', addDays(today, -40))
    : { data: [] };

  const recipients: (Recipient & { kinds: StrikeKind[]; date: string; lost: number; score: number })[] = [];
  for (const id of studentIds) {
    const own = toMessage.filter((strike) => strike.student_id === id);
    const profile = one(own[0].profiles);
    if (!profile?.whatsapp_opt_in || !profile.phone) continue;
    const date = own.map((strike) => strike.strike_date).sort().at(-1) ?? today;
    recipients.push({
      id,
      phone: profile.phone,
      full_name: profile.full_name,
      kinds: own.map((strike) => strike.kind),
      date,
      lost: own.reduce((sum, strike) => sum + pointsLost(strike), 0),
      score: monthScore(((history ?? []) as Strike[]).filter((row) => row.student_id === id), date),
    });
  }

  const summary = recipients.length
    ? await sendToRecipients(
        service,
        'announcement',
        recipients,
        (recipient) => {
          const r = recipient as (typeof recipients)[number];
          const notice = scoreNotice({ name: r.full_name ?? null, kinds: r.kinds, date: r.date, lost: r.lost, score: r.score });
          return [notice.title, notice.message];
        },
        (recipient) => `strikes:${today}:${recipient.id}`,
      )
    : { sent: 0, failed: 0, skipped: 0 };

  // Mark everything looked at, sent or not, so a failed send isn't retried
  // night after night about something old.
  const ids = fresh.map((strike) => strike.id);
  for (let i = 0; i < ids.length; i += 200) {
    await service.from('student_strikes').update({ notified_at: new Date().toISOString() }).in('id', ids.slice(i, i + 200));
  }
  return { students: recipients.length, ...summary };
}

/**
 * The owner's messages: in the office inbox and on the phones of staff who
 * turned alerts on (free), and on WhatsApp when a number is saved.
 */
async function toOwner(
  service: SupabaseClient,
  roles: StaffRole[],
  text: { title: string; message: string },
  { kind, key, url, phone }: { kind: string; key: string; url: string; phone: string | null },
) {
  const inbox = await enqueueForStaff(service, roles, { kind, key, url, title: text.title, body: text.message, urgent: true }).catch(() => ({ queued: 0 }));
  const whatsapp = phone
    ? await sendToRecipients(service, 'announcement', [{ id: null, phone, full_name: null }], () => [text.title, text.message], () => key)
    : { sent: 0, failed: 0, skipped: 0 };
  return { ...whatsapp, inbox: inbox.queued };
}

const countOf = async (query: PromiseLike<{ count: number | null; error: unknown }>) => {
  const { count, error } = await query;
  return error ? 0 : (count ?? 0);
};

/** The owner's nightly summary, when turned on in Setup › Rules. */
export async function sendDailySummary(
  service: SupabaseClient,
  { today, tomorrow, planned, holiday, unplaced }: { today: string; tomorrow: string; planned: boolean; holiday: string | null; unplaced: number },
) {
  const { data: setting, error } = await service.from('admin_private_settings').select('value').eq('key', 'daily_summary').maybeSingle();
  if (error) return { skipped: isMissingSchema(error) ? 'settings table missing' : 'could not read settings' };
  const value = (setting?.value ?? {}) as { enabled?: unknown; phone?: unknown };
  if (value.enabled !== true) return { skipped: 'turned off' };
  // The WhatsApp number is optional: the app and phone alerts are free.
  const phone = typeof value.phone === 'string' && value.phone.trim() ? value.phone : null;

  // Both lists: a rider with only a return run isn't on the daily one. The
  // run tables are missing until their database update; then only the daily one counts.
  const [{ data: trips }, runRiders, runTrips] = await Promise.all([
    service.from('daily_assignments').select('student_id, coaster_id').eq('assignment_date', tomorrow).limit(5000),
    service.from('run_riders').select('student_id').eq('run_date', tomorrow).not('trip_id', 'is', null).in('status', ['booked', 'boarded']).limit(10000),
    service.from('run_trips').select('coaster_id').eq('run_date', tomorrow),
  ]);
  const riders = new Set([...(trips ?? []), ...(runRiders.error ? [] : (runRiders.data ?? []))].map((row) => row.student_id)).size;
  const vans = new Set([...(trips ?? []), ...(runTrips.error ? [] : (runTrips.data ?? []))].map((trip) => trip.coaster_id).filter(Boolean)).size;

  const [missed, errors, noShows, receipts, appeals, leave, applications, messages] = await Promise.all([
    fetchMissedRiders(service),
    service.from('app_errors').select('hits').eq('error_day', today).limit(500),
    countOf(service.from('daily_assignments').select('id', { count: 'exact', head: true }).eq('assignment_date', today).eq('attendance_status', 'absent')),
    countOf(service.from('fee_receipts').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    countOf(service.from('student_strikes').select('id', { count: 'exact', head: true }).eq('status', 'appealed')),
    countOf(service.from('driver_leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    countOf(service.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    countOf(service.from('help_messages').select('id', { count: 'exact', head: true }).eq('status', 'open')),
  ]);

  const text = dailySummary({
    date: tomorrow,
    planned,
    holiday,
    riders,
    vans,
    unplaced,
    noShowsToday: noShows,
    repeatAbsent: missed.data.length,
    appErrors: errors.error ? 0 : (errors.data ?? []).reduce((sum, row) => sum + Number(row.hits ?? 0), 0),
    waiting: [
      { label: 'applications', count: applications },
      { label: 'receipts', count: receipts },
      { label: 'appeals', count: appeals },
      { label: 'leave requests', count: leave },
      { label: 'open messages', count: messages },
    ],
  });
  return toOwner(service, ['owner'], text, { kind: 'owner_summary', key: `summary:${today}`, url: '/admin/dashboard', phone });
}

/**
 * The owner's weekly digest, sent with Monday night's summary (same number
 * and on/off switch as the nightly summary). `today` must be a Monday.
 */
export async function sendWeeklyDigest(service: SupabaseClient, today: string) {
  const { data: setting, error } = await service.from('admin_private_settings').select('value').eq('key', 'daily_summary').maybeSingle();
  if (error) return { skipped: isMissingSchema(error) ? 'settings table missing' : 'could not read settings' };
  const value = (setting?.value ?? {}) as { enabled?: unknown; phone?: unknown };
  if (value.enabled !== true) return { skipped: 'turned off' };
  // The WhatsApp number is optional: the app and phone alerts are free.
  const phone = typeof value.phone === 'string' && value.phone.trim() ? value.phone : null;

  const from = addDays(today, -6);
  const since = `${from}T00:00:00+05:00`;
  const [rides, noShows, slips, ratings, problems, paid, spent, unpaid, applications, messages] = await Promise.all([
    countOf(service.from('daily_assignments').select('id', { count: 'exact', head: true }).gte('assignment_date', from).lte('assignment_date', today).eq('attendance_status', 'present')),
    countOf(service.from('daily_assignments').select('id', { count: 'exact', head: true }).gte('assignment_date', from).lte('assignment_date', today).eq('attendance_status', 'absent')),
    countOf(service.from('student_strikes').select('id', { count: 'exact', head: true }).gte('strike_date', from).gt('points', 0)),
    service.from('ride_ratings').select('stars').gte('trip_date', from).limit(10000),
    countOf(service.from('trip_events').select('id', { count: 'exact', head: true }).gte('trip_date', from).eq('kind', 'problem')),
    service.from('fee_payments').select('amount').gte('paid_on', from).limit(10000),
    service.from('vehicle_expenses').select('amount_pkr').gte('expense_date', from).limit(10000),
    countOf(service.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').eq('status', 'active').lte('fee_due_date', today)),
    countOf(service.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    service.from('help_messages').select('message').gte('created_at', since).limit(2000),
  ]);
  const stars = (ratings.data ?? []).map((row) => Number(row.stars)).filter(Number.isFinite);

  const text = weeklyDigest({
    from,
    to: today,
    rides,
    noShows,
    slips,
    ratings: stars.length,
    avgRating: stars.length ? stars.reduce((sum, value) => sum + value, 0) / stars.length : null,
    problems,
    collected: (paid.data ?? []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    spent: (spent.data ?? []).reduce((sum, row) => sum + (Number(row.amount_pkr) || 0), 0),
    unpaid,
    waitingApplications: applications,
    leaving: (messages.data ?? []).filter((row) => exitReasonOf(String(row.message ?? '')) !== null).length,
  });
  return toOwner(service, ['owner'], text, { kind: 'owner_digest', key: `digest:${today}`, url: '/admin/dashboard', phone });
}

/**
 * The 8 PM warning to the owner and operations staff when tomorrow's Board shifts still need
 * attention before the 9:30 PM auto-plan sends students their vans.
 */
export async function sendEveningWarning(service: SupabaseClient, { today, tomorrow }: { today: string; tomorrow: string }) {
  const { data: setting, error } = await service.from('admin_private_settings').select('value').eq('key', 'daily_summary').maybeSingle();
  if (error) return { skipped: isMissingSchema(error) ? 'settings table missing' : 'could not read settings' };
  const value = (setting?.value ?? {}) as { enabled?: unknown; phone?: unknown };
  if (value.enabled !== true) return { skipped: 'turned off' };
  // The WhatsApp number is optional: the app and phone alerts are free.
  const phone = typeof value.phone === 'string' && value.phone.trim() ? value.phone : null;

  const day = await loadRunDay(service, tomorrow);
  if (!day || day.holiday) return { skipped: day?.holiday ? 'holiday' : 'runs not set up' };
  const shifts = day.board?.shifts ?? [];
  const needsLook = shifts.filter((shift) => {
    if (shift.published) return false;
    const activeLists = shift.lists.filter((list) => list.riders.length > 0);
    if (!activeLists.length) return false;
    if (shift.fixes.length > 0) return true;
    const covered = new Set(shift.vans.flatMap((van) => [van.runId, ...van.loads.map((load) => load.runId)]));
    return activeLists.some((list) => !covered.has(list.runId));
  });
  if (!needsLook.length) return { skipped: 'all shifts clear', shifts: 0 };

  const text = eveningWarning({ date: tomorrow, shifts: needsLook.length, names: needsLook.map((shift) => shift.name) });
  const result = await toOwner(service, ['owner', 'operations'], text, { kind: 'shift_warning', key: `evening-warning:${today}`, url: '/admin/dashboard?tab=board', phone });
  return { shifts: needsLook.length, ...result };
}
