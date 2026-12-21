import { NextResponse, connection } from 'next/server';
import { safeEqual } from '@/lib/api/validate';
import { getPakistanDate } from '@/lib/date/pakistan';
import { sendWeekendReminders } from '@/lib/ops/weekend';
import { createServiceClient } from '@/lib/supabase/service';
import { drainInboxQueue } from '@/lib/reminders/queue';

/**
 * Next week's rides, to students' phones (Vercel Cron, see vercel.json):
 * Saturday 04:00 UTC = 9 AM Pakistan for everyone riding, Sunday 13:00 UTC =
 * 6 PM for students with nothing booked.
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
    const result = await sendWeekendReminders(service, getPakistanDate());
    const drained = await drainInboxQueue(service).catch(() => null);
    console.info('[cron] weekend reminders', JSON.stringify(result));
    return NextResponse.json({ ok: true, ...result, drained });
  } catch (error) {
    console.error('[cron] weekend reminders failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Reminders failed' }, { status: 500 });
  }
}
