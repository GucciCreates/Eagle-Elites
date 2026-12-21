import { NextResponse, connection } from 'next/server';
import { getPakistanDate } from '@/lib/date/pakistan';
import { safeEqual } from '@/lib/api/validate';
import { sendPushToUsers } from '@/lib/push/send';
import { createServiceClient } from '@/lib/supabase/service';
import { drainInboxQueue } from '@/lib/reminders/queue';

/**
 * Morning nudge for riders who haven't confirmed today's seat (Vercel Cron,
 * see vercel.json: 01:00 UTC = 6:00 AM Pakistan). A free phone notification
 * that opens Home, where "Will you ride today?" waits. Seats are never taken
 * away for not confirming.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get('authorization') ?? '';
  if (!secret || !safeEqual(header, `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const service = createServiceClient();
  if (!service) return NextResponse.json({ ok: true, skipped: 'service role key missing' });

  const today = getPakistanDate();
  const { data: holiday } = await service.from('holidays').select('reason').eq('date', today).maybeSingle();
  if (holiday) return NextResponse.json({ ok: true, skipped: 'no-service day' });

  const { data, error } = await service
    .from('daily_assignments')
    .select('student_id')
    .eq('assignment_date', today)
    .eq('seat_confirmed', false)
    .is('attendance_status', null)
    .limit(5000);
  if (error) {
    console.error('[cron] seat reminders failed', error.message);
    return NextResponse.json({ ok: false, error: 'Could not read today’s trips' }, { status: 500 });
  }
  const riders = (data ?? []).map((row) => row.student_id as string);
  const push = await sendPushToUsers(service, riders, {
    title: 'Riding today?',
    body: 'Tap to confirm your seat so your driver knows you’re coming.',
    url: '/dashboard',
    tag: `seat-${today}`,
  });
  console.info(`[cron] seat reminders ${today}: ${riders.length} unconfirmed, ${push.sent} notified`);
  const drained = await drainInboxQueue(service).catch(() => null);
  return NextResponse.json({ ok: true, date: today, unconfirmed: riders.length, ...push, drained });
}
