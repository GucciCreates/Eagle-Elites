import { NextResponse, connection } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { sendToRecipients, type Recipient } from '@/lib/whatsapp/send';
import { safeEqual } from '@/lib/api/validate';
import { formatPkr } from '@/lib/money';
import { monthlyFee } from '@/lib/onboarding/pricing';
import { refreshFeeStatus } from '@/lib/ops/fee-month';
import { feeDate, feeReminderFor, REMIND_DAYS, type FeeFields } from '@/lib/fees';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { drainInboxQueue, runReminderJob } from '@/lib/reminders/queue';

/**
 * Fee reminders, every morning (Vercel Cron, see vercel.json). Each student is
 * reminded on their own date: three days before the fee is due, and the day
 * after it if nothing has come in. The send log keeps each reminder to once per
 * due date. `?type=due|overdue` sends that one now to everyone with a fee due,
 * for testing.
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

  const refreshed = await refreshFeeStatus(service);
  const today = getPakistanDate();
  const asked = new URL(request.url).searchParams.get('type');
  const only = asked === 'due' || asked === 'overdue' ? asked : null;

  const [{ data: students }, { data: routes }] = await Promise.all([
    service
      .from('profiles')
      .select('id, phone, full_name, route_id, payment_reference, wants_ac, fee_due_date, fee_extended_until')
      .eq('role', 'student')
      .eq('status', 'active')
      .eq('whatsapp_opt_in', true)
      .lte('fee_due_date', addDays(today, REMIND_DAYS))
      .limit(5000),
    service.from('routes').select('id, price'),
  ]);

  const priceByRoute = new Map(
    (routes ?? []).map((route) => [route.id as string, route.price as number]),
  );
  type Student = Recipient & FeeFields & { route_id: string | null; payment_reference?: string | null; wants_ac?: boolean | null };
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

  const notExtended = (student: Student) => !(student.fee_extended_until && student.fee_extended_until >= today);
  const due = list.filter((student) => {
    if (!only) return feeReminderFor(student, today) === 'due';
    return only === 'due' && Boolean(student.fee_due_date && student.fee_due_date >= today && student.fee_due_date <= addDays(today, REMIND_DAYS) && notExtended(student));
  });
  const overdue = list.filter((student) => {
    if (!only) return feeReminderFor(student, today) === 'overdue';
    return only === 'overdue' && Boolean(student.fee_due_date && student.fee_due_date < today && notExtended(student));
  });
  const dueDate = (r: Recipient) => (r as Student).fee_due_date as string;
  const sentDue = await sendToRecipients(service, 'fee_due', due, (r) => [r.full_name || 'Student', amountFor(r), feeDate(dueDate(r), today)], (r) => `fee_due:${dueDate(r)}:${r.id}`);
  const sentOverdue = await sendToRecipients(service, 'fee_overdue', overdue, (r) => [r.full_name || 'Student', amountFor(r)], (r) => `fee_overdue:${dueDate(r)}:${r.id}`);

  // Also queue free in-app/push fee reminders through the once-a-day slot so
  // this cron and the 5-minute clock never double-enqueue or double-refresh.
  const inboxQueued = await runReminderJob(service, 'fee_reminders').catch(() => 0);
  const drained = await drainInboxQueue(service).catch(() => null);

  return NextResponse.json({ ok: true, date: today, refreshed, due: sentDue, overdue: sentOverdue, inboxQueued, drained });
}
