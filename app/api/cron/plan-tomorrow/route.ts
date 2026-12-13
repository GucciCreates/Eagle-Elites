import { NextResponse, connection } from 'next/server';
import { addDays, getPakistanDate, weekdayOf } from '@/lib/date/pakistan';
import { safeEqual } from '@/lib/api/validate';
import { sendDailySummary, sendStrikeNotices, sendWeeklyDigest } from '@/lib/ops/nightly';
import { planDay } from '@/lib/ops/publish-plan';
import { publishRunDay } from '@/lib/runs/day';
import { createServiceClient } from '@/lib/supabase/service';

/**
 * Publishes tomorrow's plan every evening (Vercel Cron, see vercel.json:
 * 16:30 UTC = 9:30 PM Pakistan, after the 9:00 PM "not riding" cutoff).
 * Turn it off in the admin Settings tab (operations.auto_plan). The same run
 * sends students private strike notes and the owner's nightly summary.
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

  const today = getPakistanDate();
  const date = addDays(today, 1);
  let planResult: { inserted: number; unplaced: number; holiday: string | null; whatsapp: unknown; runs?: unknown } | null = null;
  let planFailed = false;
  if (autoPlan) {
    try {
      // Runs first: their vans and riders are then left out of the older plan.
      const runs = await publishRunDay(service, date);
      const { plan, inserted, whatsapp } = await planDay(service, date, { dryRun: false });
      const unplaced = plan.routes.reduce((sum, route) => sum + route.unplaced.length, 0) + (runs?.stuck ?? 0);
      planResult = { inserted, unplaced, holiday: plan.holiday, whatsapp, ...(runs ? { runs } : {}) };
      console.info(`[cron] plan ${date}: ${inserted} trips added, ${runs?.trips ?? 0} run vans, ${unplaced} unplaced${plan.holiday ? `, holiday: ${plan.holiday}` : ''}`);
    } catch (error) {
      planFailed = true;
      console.error('[cron] plan failed', error instanceof Error ? error.message : error);
    }
  }

  // These run even when auto-plan is off: strike notes go to students only,
  // the summary to the owner's own number (Setup › Operations).
  const strikes = await sendStrikeNotices(service, today).catch((error) => {
    console.error('[cron] strike notices failed', error instanceof Error ? error.message : error);
    return { error: 'failed' };
  });
  const summary = await sendDailySummary(service, {
    today,
    tomorrow: date,
    planned: autoPlan,
    holiday: planResult?.holiday ?? null,
    unplaced: planResult?.unplaced ?? 0,
  }).catch((error) => {
    console.error('[cron] summary failed', error instanceof Error ? error.message : error);
    return { error: 'failed' };
  });

  // Monday nights also bring the week in one message.
  const digest =
    weekdayOf(today) === 'Monday'
      ? await sendWeeklyDigest(service, today).catch((error) => {
          console.error('[cron] weekly digest failed', error instanceof Error ? error.message : error);
          return { error: 'failed' };
        })
      : { skipped: 'not Monday' };

  if (planFailed) return NextResponse.json({ ok: false, error: 'Plan failed', strikes, summary, digest }, { status: 500 });
  return NextResponse.json({ ok: true, date, ...(planResult ?? { skipped: 'auto plan is off' }), strikes, summary, digest });
}
