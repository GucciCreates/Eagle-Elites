import { NextResponse, connection } from 'next/server';
import { safeEqual } from '@/lib/api/validate';
import { drainInboxQueue, runScheduledReminders } from '@/lib/reminders/queue';
import { createServiceClient } from '@/lib/supabase/service';

/**
 * 5-minute reminder clock (called by Supabase pg_cron `eagles-elite-reminders`
 * once the Vault secrets are saved, or manually for testing).
 *
 * 1. Runs any daily reminder job whose Pakistan-time window is open (each job
 *    claims a once-per-day slot in `reminder_runs`, so repeats stay quiet).
 * 2. Drains due `inbox_messages` through free Web Push notifications while
 *    respecting quiet hours (10 PM–7 AM PKT) and the daily non-urgent cap.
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

  const scheduled = await runScheduledReminders(service);
  const drained = await drainInboxQueue(service);
  return NextResponse.json({ ok: true, scheduled, drained });
}
