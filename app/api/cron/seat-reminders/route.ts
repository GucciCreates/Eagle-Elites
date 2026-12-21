import { NextResponse, connection } from 'next/server';
import { safeEqual } from '@/lib/api/validate';
import { createServiceClient } from '@/lib/supabase/service';
import { getPakistanDate, weekdayOf } from '@/lib/date/pakistan';
import { drainInboxQueue, runReminderJob } from '@/lib/reminders/queue';

/**
 * Morning nudge for riders who haven't confirmed today's seat (Vercel Cron,
 * see vercel.json: 01:00 UTC = 6:00 AM Pakistan). It goes through the same
 * reminder queue as the 5-minute clock, so whichever runs first sends it and
 * nobody gets it twice. A free phone notification that opens Home, where
 * "Will you ride today?" waits. Seats are never taken away for not confirming.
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
  try {
    if (weekdayOf(getPakistanDate()) === 'Sunday') return NextResponse.json({ ok: true, skipped: 'Sunday' });
    const queued = await runReminderJob(service, 'seat_reminders');
    const drained = await drainInboxQueue(service);
    return NextResponse.json({ ok: true, queued, drained });
  } catch (error) {
    console.error('[cron] seat reminders failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Reminders failed' }, { status: 500 });
  }
}
