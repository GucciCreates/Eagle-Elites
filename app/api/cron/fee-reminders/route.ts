import { NextResponse, connection } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { sendToRecipients, type Recipient } from '@/lib/whatsapp/send';
import { safeEqual } from '@/lib/api/validate';
import { formatPkr } from '@/lib/money';
import { monthlyFee } from '@/lib/onboarding/pricing';
import { rollFeeMonth } from '@/lib/ops/fee-month';
import { dueDateText, feeReminderFor } from '@/lib/ops/fee-reminder-day';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings } from '@/lib/settings/operations';
import { getPakistanDate } from '@/lib/date/pakistan';

/**
 * Fee reminders, every morning (Vercel Cron, see vercel.json). Which one goes
 * out follows the due day in Setup › Operations (lib/ops/fee-reminder-day):
 * "due" from the 1st to the due day, "overdue" in the few days after it, to
 * active, opted-in students who haven't paid. Each student gets each reminder
 * at most once a month. `?type=due|overdue` sends that one now, for testing.
 */
export async function GET(request: Request) {
  await connection(); // always run at request time, never prerender
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get('authorization') ?? '';
  if (!secret || !safeEqual(header, `Bearer ${secret}`)) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401 },
    );
  }

  const service = createServiceClient();
  if (!service) {
    console.info(
      '[cron] fee reminders skipped: SUPABASE_SERVICE_ROLE_KEY not set',
    );
    return NextResponse.json({ ok: true, skipped: 'service role key missing' });
  }

  // Before anyone is reminded: last month's "paid" doesn't carry over.
  const rolled = await rollFeeMonth(service);

  const today = getPakistanDate();
  const month = today.slice(0, 7); // "2026-11"
  const dueDay = (await fetchOperationsSettings(service))?.fee_due_day ?? DEFAULT_OPERATIONS_SETTINGS.fee_due_day;
  const asked = new URL(request.url).searchParams.get('type');
  const type = asked === 'due' || asked === 'overdue' ? asked : feeReminderFor(today, dueDay);
  if (!type) return NextResponse.json({ ok: true, type: null, month, dueDay, rolled });

  const [{ data: students }, { data: routes }] = await Promise.all([
    service
      .from('profiles')
      .select('id, phone, full_name, route_id, fee_status, payment_reference, wants_ac')
      .eq('role', 'student')
      .eq('status', 'active')
      .eq('whatsapp_opt_in', true)
      .neq('fee_status', 'paid'),
    service.from('routes').select('id, price'),
  ]);

  const priceByRoute = new Map(
    (routes ?? []).map((route) => [route.id as string, route.price as number]),
  );
  type Student = Recipient & { route_id: string | null; payment_reference?: string | null; wants_ac?: boolean | null };
  const list = (students ?? []) as Student[];
  // The amount and, when the student has one, the reference to put in the
  // transfer note, so the receipt can be matched without asking.
  const amountFor = (r: Recipient) => {
    const student = r as Student;
    const price = priceByRoute.get(student.route_id ?? '');
    // Route price plus the AC surcharge for riders in an AC van.
    const amount = price ? formatPkr(monthlyFee(Number(price), Boolean(student.wants_ac))) : 'your monthly fee';
    return student.payment_reference ? `${amount} (reference ${student.payment_reference})` : amount;
  };

  const summary =
    type === 'due'
      ? await sendToRecipients(
          service,
          'fee_due',
          list,
          (r) => [r.full_name || 'Student', amountFor(r), dueDateText(today, dueDay)],
          (r) => `fee_due:${month}:${r.id}`,
        )
      : await sendToRecipients(
          service,
          'fee_overdue',
          list,
          (r) => [r.full_name || 'Student', amountFor(r)],
          (r) => `fee_overdue:${month}:${r.id}`,
        );

  return NextResponse.json({ ok: true, type, month, dueDay, rolled, ...summary });
}
