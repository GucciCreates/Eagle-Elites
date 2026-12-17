/**
 * Which fee reminder goes out on a given Pakistan date, from the due day the
 * owner set (Setup › Operations). The job runs every morning; each student gets
 * each reminder at most once a month (the send log skips repeats), so a missed
 * morning is caught up the next day.
 *
 *   1st … due day         "fee due" (by the due date)
 *   due day + 1 … + 3     "fee overdue" (a few days of catch-up, never later,
 *                          so a student who joins late in the month isn't told
 *                          they're late)
 */
export const OVERDUE_CATCH_UP_DAYS = 3;

export type FeeReminder = 'due' | 'overdue';

export function feeReminderFor(today: string, dueDay: number): FeeReminder | null {
  const day = Number(today.slice(8, 10));
  if (day >= 1 && day <= dueDay) return 'due';
  if (day > dueDay && day <= dueDay + OVERDUE_CATCH_UP_DAYS) return 'overdue';
  return null;
}

/** "10 December" for the due date of today's month. */
export function dueDateText(today: string, dueDay: number) {
  const month = new Date(`${today.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString('en-PK', { month: 'long', timeZone: 'UTC' });
  return `${dueDay} ${month}`;
}
