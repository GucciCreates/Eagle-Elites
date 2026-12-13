import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from '@/lib/date/pakistan';
import { rollingPoints, type Strike, type StrikeKind } from '@/lib/punctuality';
import { sendToRecipients, type Recipient } from '@/lib/whatsapp/send';
import { exitReasonOf } from '@/lib/insights';
import { dailySummary, strikeNotice, weeklyDigest } from './nightly-messages';
import { isMissingSchema } from './publish-plan';
import { ABSENCE_WINDOW_DAYS, findAbsenceAlerts, type AttendanceRow } from './absence';

type Profile = { id: string; full_name: string | null; phone: string | null; whatsapp_opt_in: boolean | null };
type NewStrike = Pick<Strike, 'id' | 'student_id' | 'strike_date' | 'kind' | 'points' | 'status'> & { profiles: Profile | Profile[] | null };

const one = <T,>(value: T | T[] | null) => (Array.isArray(value) ? (value[0] ?? null) : value);

/**
 * Sends each student one private WhatsApp about strikes recorded since the
 * last run (students only, never parents), then marks them notified so
 * nobody hears about the same strike twice. Free emergency cancels (0
 * points) and strikes already forgiven are not messaged.
 */
export async function sendStrikeNotices(service: SupabaseClient, today: string) {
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

  // Totals over the last 30 days, worked out the same way the database does.
  const { data: history } = studentIds.length
    ? await service.from('student_strikes').select('student_id, strike_date, points, status').in('student_id', studentIds).gte('strike_date', addDays(today, -30))
    : { data: [] };
  const totals = new Map<string, number>();
  for (const id of studentIds) {
    const own = ((history ?? []) as Strike[]).filter((row) => row.student_id === id).map((row) => ({ ...row, points: Number(row.points) }));
    totals.set(id, rollingPoints(own, today));
  }

  const recipients: (Recipient & { kinds: StrikeKind[]; date: string; points: number })[] = [];
  for (const id of studentIds) {
    const own = toMessage.filter((strike) => strike.student_id === id);
    const profile = one(own[0].profiles);
    if (!profile?.whatsapp_opt_in || !profile.phone) continue;
    recipients.push({
      id,
      phone: profile.phone,
      full_name: profile.full_name,
      kinds: own.map((strike) => strike.kind),
      date: own.map((strike) => strike.strike_date).sort().at(-1) ?? today,
      points: totals.get(id) ?? 0,
    });
  }

  const summary = recipients.length
    ? await sendToRecipients(
        service,
        'announcement',
        recipients,
        (recipient) => {
          const r = recipient as (typeof recipients)[number];
          const notice = strikeNotice({ name: r.full_name ?? null, kinds: r.kinds, date: r.date, points: r.points });
          return [notice.title, notice.message];
        },
        (recipient) => `strikes:${today}:${recipient.id}`,
      )
    : { sent: 0, failed: 0, skipped: 0 };

  // Mark everything looked at, sent or not, so a failed send isn't retried
  // night after night about an old strike.
  const ids = fresh.map((strike) => strike.id);
  for (let i = 0; i < ids.length; i += 200) {
    await service.from('student_strikes').update({ notified_at: new Date().toISOString() }).in('id', ids.slice(i, i + 200));
  }
  return { students: recipients.length, ...summary };
}

const countOf = async (query: PromiseLike<{ count: number | null; error: unknown }>) => {
  const { count, error } = await query;
  return error ? 0 : (count ?? 0);
};

/** The owner's nightly WhatsApp, when turned on in Setup › Operations. */
export async function sendDailySummary(
  service: SupabaseClient,
  { today, tomorrow, planned, holiday, unplaced }: { today: string; tomorrow: string; planned: boolean; holiday: string | null; unplaced: number },
) {
  const { data: setting, error } = await service.from('admin_private_settings').select('value').eq('key', 'daily_summary').maybeSingle();
  if (error) return { skipped: isMissingSchema(error) ? 'settings table missing' : 'could not read settings' };
  const value = (setting?.value ?? {}) as { enabled?: unknown; phone?: unknown };
  if (value.enabled !== true || typeof value.phone !== 'string' || !value.phone.trim()) return { skipped: 'turned off' };

  // Both lists: a rider with only a return run isn't on the daily one. The
  // run tables are missing until their database update; then only the daily one counts.
  const [{ data: trips }, runRiders, runTrips] = await Promise.all([
    service.from('daily_assignments').select('student_id, coaster_id').eq('assignment_date', tomorrow).limit(5000),
    service.from('run_riders').select('student_id').eq('run_date', tomorrow).not('trip_id', 'is', null).in('status', ['booked', 'boarded']).limit(10000),
    service.from('run_trips').select('coaster_id').eq('run_date', tomorrow),
  ]);
  const riders = new Set([...(trips ?? []), ...(runRiders.error ? [] : (runRiders.data ?? []))].map((row) => row.student_id)).size;
  const vans = new Set([...(trips ?? []), ...(runTrips.error ? [] : (runTrips.data ?? []))].map((trip) => trip.coaster_id).filter(Boolean)).size;

  const [attendance, errors, noShows, receipts, appeals, leave, applications, messages] = await Promise.all([
    service
      .from('daily_assignments')
      .select('student_id, assignment_date, attendance_status')
      .gte('assignment_date', addDays(today, -ABSENCE_WINDOW_DAYS))
      .lte('assignment_date', today)
      .not('attendance_status', 'is', null)
      .limit(20000),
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
    repeatAbsent: attendance.error ? 0 : findAbsenceAlerts((attendance.data ?? []) as AttendanceRow[]).length,
    appErrors: errors.error ? 0 : (errors.data ?? []).reduce((sum, row) => sum + Number(row.hits ?? 0), 0),
    waiting: [
      { label: 'applications', count: applications },
      { label: 'receipts', count: receipts },
      { label: 'appeals', count: appeals },
      { label: 'leave requests', count: leave },
      { label: 'open messages', count: messages },
    ],
  });
  return sendToRecipients(service, 'announcement', [{ id: null, phone: value.phone, full_name: null }], () => [text.title, text.message], () => `summary:${today}`);
}

/**
 * The owner's weekly digest, sent with Monday night's summary (same number
 * and on/off switch as the nightly summary). `today` must be a Monday.
 */
export async function sendWeeklyDigest(service: SupabaseClient, today: string) {
  const { data: setting, error } = await service.from('admin_private_settings').select('value').eq('key', 'daily_summary').maybeSingle();
  if (error) return { skipped: isMissingSchema(error) ? 'settings table missing' : 'could not read settings' };
  const value = (setting?.value ?? {}) as { enabled?: unknown; phone?: unknown };
  if (value.enabled !== true || typeof value.phone !== 'string' || !value.phone.trim()) return { skipped: 'turned off' };

  const from = addDays(today, -6);
  const since = `${from}T00:00:00+05:00`;
  const [rides, noShows, strikes, ratings, problems, paid, spent, unpaid, applications, messages] = await Promise.all([
    countOf(service.from('daily_assignments').select('id', { count: 'exact', head: true }).gte('assignment_date', from).lte('assignment_date', today).eq('attendance_status', 'present')),
    countOf(service.from('daily_assignments').select('id', { count: 'exact', head: true }).gte('assignment_date', from).lte('assignment_date', today).eq('attendance_status', 'absent')),
    countOf(service.from('student_strikes').select('id', { count: 'exact', head: true }).gte('strike_date', from).gt('points', 0)),
    service.from('ride_ratings').select('stars').gte('trip_date', from).limit(10000),
    countOf(service.from('trip_events').select('id', { count: 'exact', head: true }).gte('trip_date', from).eq('kind', 'problem')),
    service.from('fee_payments').select('amount').gte('recorded_at', since).limit(10000),
    service.from('vehicle_expenses').select('amount_pkr').gte('expense_date', from).limit(10000),
    countOf(service.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').eq('status', 'active').neq('fee_status', 'paid')),
    countOf(service.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    service.from('help_messages').select('message').gte('created_at', since).limit(2000),
  ]);
  const stars = (ratings.data ?? []).map((row) => Number(row.stars)).filter(Number.isFinite);

  const text = weeklyDigest({
    from,
    to: today,
    rides,
    noShows,
    strikes,
    ratings: stars.length,
    avgRating: stars.length ? stars.reduce((sum, value) => sum + value, 0) / stars.length : null,
    problems,
    collected: (paid.data ?? []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    spent: (spent.data ?? []).reduce((sum, row) => sum + (Number(row.amount_pkr) || 0), 0),
    unpaid,
    waitingApplications: applications,
    leaving: (messages.data ?? []).filter((row) => exitReasonOf(String(row.message ?? '')) !== null).length,
  });
  return sendToRecipients(service, 'announcement', [{ id: null, phone: value.phone, full_name: null }], () => [text.title, text.message], () => `digest:${today}`);
}
