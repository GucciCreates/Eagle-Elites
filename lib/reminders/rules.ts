import { normalizePkPhone } from '@/lib/phone';

/** Quiet hours in Pakistan time: non-urgent reminders wait until morning. */
export const QUIET_START = '22:00';
export const QUIET_END = '07:00';

/** Max non-urgent phone notifications sent to one person per Pakistan day. */
export const MAX_DAILY_PUSH = 4;

/** How many times a failing push notification is retried before marking failed. */
export const MAX_ATTEMPTS = 3;

export type DailyReminderKind =
  | 'seat_reminders'
  | 'driver_check'
  | 'fee_reminders'
  | 'missing_docs'
  | 'weekend_sat'
  | 'weekend_sun'
  | 'driver_tomorrow';

export type DeliveryDecision = 'send' | 'wait_quiet' | 'hold_cap';

/** True between 10:00 PM and 6:59 AM Pakistan time. */
export function isQuietHours(pakistanTime: string): boolean {
  return pakistanTime >= QUIET_START || pakistanTime < QUIET_END;
}

/**
 * Decides whether a queued message may fire as a phone notification right now.
 * Urgent messages (approvals, photo rejections, leave decisions, overdue fees,
 * driver checks, tomorrow shifts) ignore quiet hours and the daily limit.
 */
export function canDeliverNow({
  urgent,
  pakistanTime,
  sentToday,
}: {
  urgent: boolean;
  pakistanTime: string;
  sentToday: number;
}): DeliveryDecision {
  if (urgent) return 'send';
  if (isQuietHours(pakistanTime)) return 'wait_quiet';
  if (sentToday >= MAX_DAILY_PUSH) return 'hold_cap';
  return 'send';
}

const inWindow = (time: string, start: string, end: string) => time >= start && time <= end;

/**
 * Which daily reminders are currently inside their send window (Pakistan time).
 * Each job is claimed once per day in `reminder_runs`, so overlapping 5-minute
 * ticks never double-queue anything.
 */
export function dueDailyJobs(pakistanTime: string, weekday: string): DailyReminderKind[] {
  const due: DailyReminderKind[] = [];
  const monToSat = weekday !== 'Sunday';

  if (monToSat && inWindow(pakistanTime, '06:00', '08:30')) due.push('seat_reminders');
  if (monToSat && inWindow(pakistanTime, '07:15', '09:00')) due.push('driver_check');
  if (inWindow(pakistanTime, '09:00', '12:00')) due.push('fee_reminders');
  if ((weekday === 'Monday' || weekday === 'Thursday') && inWindow(pakistanTime, '11:00', '14:00')) {
    due.push('missing_docs');
  }
  if (weekday === 'Saturday' && inWindow(pakistanTime, '09:00', '12:00')) due.push('weekend_sat');
  if (weekday === 'Sunday' && inWindow(pakistanTime, '18:00', '20:30')) due.push('weekend_sun');
  if (inWindow(pakistanTime, '21:35', '22:30')) due.push('driver_tomorrow');

  return due;
}

/**
 * Free fallback: builds a wa.me link so the office can forward an undelivered
 * message from its own WhatsApp without paying for Meta Business API templates.
 */
export function whatsappForwardLink(
  phone: string | null | undefined,
  title: string,
  body: string,
): string | null {
  const e164 = normalizePkPhone(phone);
  if (!e164) return null;
  const text = `Eagles Elite — ${title}\n\n${body}`;
  return `https://wa.me/${e164}?text=${encodeURIComponent(text)}`;
}

/** Too important to rest on a phone alert alone: these always go by email too. */
export const ALWAYS_EMAIL = ['approved', 'application_back', 'photo_back', 'fee_due', 'fee_overdue'];

/** Whether a student's message also goes by email, once the phone alerts have run. */
export function shouldEmail(row: { kind: string; status: string; read_at: string | null; forwarded_at: string | null }): boolean {
  if (ALWAYS_EMAIL.includes(row.kind)) return row.status !== 'queued' && row.status !== 'expired';
  // Everything else only when no phone was reached and nobody has seen it yet.
  return (row.status === 'no_device' || row.status === 'failed') && !row.read_at && !row.forwarded_at;
}

const KIND_LABELS: Record<string, string> = {
  approved: 'Approved',
  application_back: 'Application',
  photo_back: 'Photo',
  leave: 'Driver leave',
  fee_due: 'Fee due',
  fee_overdue: 'Fee overdue',
  seat_confirm: 'Seat confirm',
  next_week: 'Next week',
  not_booked: 'Book rides',
  driver_check: 'Van check',
  driver_tomorrow: 'Tomorrow shifts',
  missing_docs: 'Missing photos',
  owner_summary: 'Nightly summary',
  owner_digest: 'Weekly digest',
  shift_warning: 'Shifts to check',
  plan_failed: 'Plan failed',
};

/** Short human label for a reminder kind in the office log. */
export function reminderKindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind.replace(/_/g, ' ');
}
