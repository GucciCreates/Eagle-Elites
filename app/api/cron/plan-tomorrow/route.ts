import { NextResponse, connection } from 'next/server';
import { drainInboxQueue, enqueueForStaff, runReminderJob } from '@/lib/reminders/queue';
import { addDays, getPakistanDate, weekdayOf } from '@/lib/date/pakistan';
import { safeEqual } from '@/lib/api/validate';
import { sendDailySummary, sendScoreNotices, sendWeeklyDigest } from '@/lib/ops/nightly';
import { askStillRiding } from '@/lib/ops/weekend';
import { planDay } from '@/lib/ops/publish-plan';
import { publishRunDay } from '@/lib/runs/day';
import { createServiceClient } from '@/lib/supabase/service';
import { refreshFeeStatus } from '@/lib/ops/fee-month';

/**
 * Publishes tomorrow's plan every evening (Vercel Cron, see vercel.json:
 * 16:30 UTC = 9:30 PM Pakistan, after the 9:00 PM "not riding" cutoff).
 * Turn it off in the admin Settings tab (operations.auto_plan). The same run
 * sends students private score notes, asks "Still riding?" after three missed
 * days, and sends the owner's nightly summary.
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
  // Also in the morning job, so a missed run heals itself.
  await refreshFeeStatus(service);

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
      await enqueueForStaff(service, ['owner', 'operations'], {
        kind: 'plan_failed',
        title: 'Tomorrow’s plan failed',
        body: `Automatic planning for ${date} failed. Open Today › Board to check and publish manually.`,
        url: '/admin/dashboard?tab=board',
        key: `plan_failed:${date}`,
        urgent: true,
      }).catch(() => undefined);
    }
  }

  // These run even when auto-plan is off: score notes go to students only,
  // the summary to the owner's own number (Setup › Rules).
  const scores = await sendScoreNotices(service, today).catch((error) => {
    console.error('[cron] score notices failed', error instanceof Error ? error.message : error);
    return { error: 'failed' };
  });
  const asked = await askStillRiding(service, today).catch((error) => {
    console.error('[cron] still riding failed', error instanceof Error ? error.message : error);
    return { error: 'failed' };
  });
  const summary = await sendDailySummary(service, {
    today,
    tomorrow: date,
    planned: autoPlan && !planFailed,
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

  // Drivers hear about tomorrow once the plan is out (the 5-minute clock also
  // tries until 10:30 PM), then everything queued tonight goes out.
  const drivers = await runReminderJob(service, 'driver_tomorrow').catch((error) => {
    console.error('[cron] driver reminders failed', error instanceof Error ? error.message : error);
    return 'error';
  });
  const drained = await drainInboxQueue(service).catch(() => null);

  if (planFailed) return NextResponse.json({ ok: false, error: 'Plan failed', scores, asked, summary, digest, drivers, drained }, { status: 500 });
  return NextResponse.json({ ok: true, date, ...(planResult ?? { skipped: 'auto plan is off' }), scores, asked, summary, digest, drivers, drained });
}
