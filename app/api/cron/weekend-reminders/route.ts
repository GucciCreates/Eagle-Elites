import { NextResponse, connection } from 'next/server';
import { safeEqual } from '@/lib/api/validate';
import { getPakistanDate, weekdayOf } from '@/lib/date/pakistan';
import { createServiceClient } from '@/lib/supabase/service';
import { drainInboxQueue, runReminderJob } from '@/lib/reminders/queue';

/**
 * Next week's rides, to students' phones and inboxes (Vercel Cron, see
 * vercel.json): Saturday 04:00 UTC = 9 AM Pakistan for everyone riding,
 * Sunday 13:00 UTC = 6 PM for students with nothing booked. Same queue as
 * the 5-minute clock, so each student gets each reminder once.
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
  const weekday = weekdayOf(getPakistanDate());
  if (weekday !== 'Saturday' && weekday !== 'Sunday') return NextResponse.json({ ok: true, skipped: 'not the weekend' });
  try {
    const queued = await runReminderJob(service, weekday === 'Saturday' ? 'weekend_sat' : 'weekend_sun');
    const drained = await drainInboxQueue(service);
    console.info('[cron] weekend reminders', JSON.stringify({ queued, drained }));
    return NextResponse.json({ ok: true, queued, drained });
  } catch (error) {
    console.error('[cron] weekend reminders failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Reminders failed' }, { status: 500 });
  }
}
