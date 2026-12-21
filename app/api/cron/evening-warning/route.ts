import { NextResponse, connection } from 'next/server';
import { drainInboxQueue } from '@/lib/reminders/queue';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { safeEqual } from '@/lib/api/validate';
import { sendEveningWarning } from '@/lib/ops/nightly';
import { createServiceClient } from '@/lib/supabase/service';

/**
 * Warns the owner (inbox, phone alerts, and WhatsApp if a number is saved) at 8:00 PM Pakistan (15:00 UTC) if tomorrow's
 * Board shifts still need attention before the 9:30 PM auto-plan goes out.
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

  const { data: settings } = await service.from('app_settings').select('value').eq('key', 'operations').maybeSingle();
  const autoPlan = (settings?.value as { auto_plan?: boolean } | undefined)?.auto_plan !== false;
  if (!autoPlan) return NextResponse.json({ ok: true, skipped: 'auto plan is off' });

  const today = getPakistanDate();
  const tomorrow = addDays(today, 1);
  const warning = await sendEveningWarning(service, { today, tomorrow });
  const drained = await drainInboxQueue(service).catch(() => null);
  return NextResponse.json({ ok: true, date: tomorrow, warning, drained });
}
