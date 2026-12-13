/**
 * The punctuality score: every student starts each month at 100 and loses
 * points for keeping the van from leaving on time. The database
 * (20261204000000_admin_app_v2.sql, 20261215000000_score.sql) records what
 * happened in student_strikes; these helpers turn it into the score.
 */

export type StrikeKind = 'no_show' | 'kept_waiting' | 'late_cancel' | 'missed_return' | 'other';
export type StrikeStatus = 'active' | 'appealed' | 'forgiven' | 'kept';

/** One row of student_strikes. `points` is 1, 0.5 or 0: 10, 5 or no points off the score. */
export type Strike = {
  id: string;
  student_id: string;
  strike_date: string;
  kind: StrikeKind;
  points: number;
  note: string | null;
  status: StrikeStatus;
  appeal_reason: string | null;
  decision_note: string | null;
  created_at?: string;
};
type Counted = Pick<Strike, 'strike_date' | 'points' | 'status'>;

export const STRIKE_LABELS: Record<StrikeKind, string> = {
  no_show: 'Not at the stop',
  kept_waiting: 'Kept the van waiting',
  late_cancel: 'Cancelled after the cutoff',
  missed_return: 'Missed the return van',
  other: 'Other',
};

export const STRIKE_STATUS_LABELS: Record<StrikeStatus, string> = {
  active: 'Counts',
  appealed: 'Appeal sent',
  forgiven: 'Forgiven',
  kept: 'Appeal not accepted',
};

export const FULL_SCORE = 100;
/** Under this the student is warned and the month is not a clean one. */
export const WARN_BELOW = 70;
/** Under this the office calls the student. */
export const CALL_BELOW = 50;

/** What a row takes off the score while it stands (an appeal still counts until it's decided). */
export const pointsOff = (row: Pick<Strike, 'points'>) => (Number(row.points) || 0) * 10;
export const pointsLost = (row: Pick<Strike, 'points' | 'status'>) => (row.status === 'forgiven' ? 0 : pointsOff(row));

/** The score for the month `date` is in. */
export function monthScore(rows: Counted[], date: string) {
  const lost = rows.filter((row) => row.strike_date.startsWith(date.slice(0, 7))).reduce((sum, row) => sum + pointsLost(row), 0);
  return Math.max(0, FULL_SCORE - lost);
}

export type ScoreTone = 'good' | 'info' | 'warn' | 'bad';
export const scoreTone = (score: number): ScoreTone => (score < CALL_BELOW ? 'bad' : score < WARN_BELOW ? 'warn' : score < FULL_SCORE ? 'info' : 'good');

/** What a low score means for the student; null while there is nothing to warn about. */
export function scoreWarning(score: number) {
  if (score < CALL_BELOW) return { title: 'The office will call you', text: 'Your score is very low this month. Please be at your stop on time.' };
  if (score < WARN_BELOW) return { title: 'Your score is getting low', text: `Please be at your stop on time. Under ${CALL_BELOW} the office calls you.` };
  return null;
}

/** Lost points can be appealed once, while they still count. */
export function canAppeal(strike: Pick<Strike, 'status' | 'points' | 'appeal_reason'>) {
  return strike.status === 'active' && Number(strike.points) > 0 && !strike.appeal_reason;
}

/** A month is "clean" with a score of WARN_BELOW or more and that month's fee paid by the due day. */
export function isCleanMonth(rows: Counted[], month: string, paidOn: string | null, dueDay: number) {
  const prefix = month.slice(0, 7);
  if (monthScore(rows, month) < WARN_BELOW || !paidOn) return false;
  // Paid before the month started, or by the due day of that month.
  if (paidOn.slice(0, 7) < prefix) return true;
  return paidOn.slice(0, 7) === prefix && Number(paidOn.slice(8, 10)) <= dueDay;
}

/** Why the points were lost, in the rider's words. */
export function strikeReason(kind: StrikeKind, waitMinutes: number) {
  switch (kind) {
    case 'no_show':
      return 'The van came to your stop and you weren’t there.';
    case 'kept_waiting':
      return `The van waited more than ${waitMinutes} minutes for you.`;
    case 'late_cancel':
      return 'You cancelled after the cutoff, with no free emergency cancel left this month.';
    case 'missed_return':
      return 'You didn’t take the return van you had picked.';
    default:
      return 'Added by the office.';
  }
}
