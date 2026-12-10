/**
 * Punctuality rules shared by the student, driver and admin apps. The
 * database (20261204000000_admin_app_v2.sql) records the strikes; these
 * helpers only describe them.
 */

export type StrikeKind = 'no_show' | 'kept_waiting' | 'late_cancel' | 'missed_return' | 'other';
export type StrikeStatus = 'active' | 'appealed' | 'forgiven' | 'kept';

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

/** Points a strike adds right now (forgiven ones add nothing). */
export function countedPoints(strike: Pick<Strike, 'points' | 'status'>) {
  return strike.status === 'forgiven' ? 0 : Number(strike.points) || 0;
}

/** "1", "1½", "½", "0" */
export function formatPoints(points: number) {
  const whole = Math.floor(points + 1e-9);
  const half = points - whole >= 0.5 - 1e-9;
  if (!whole && half) return '½';
  return `${whole}${half ? '½' : ''}`;
}

export type Ladder = { level: 0 | 1 | 2 | 3 | 5; title: string; text: string; tone: 'good' | 'info' | 'warn' | 'bad' };

/** What the current points mean, following the agreed ladder. */
export function ladderStep(points: number): Ladder {
  if (points >= 5) return { level: 5, title: 'Seat at risk', text: 'At 5 strikes your seat is paused for a week and the office will call you.', tone: 'bad' };
  if (points >= 3) return { level: 3, title: 'Final warning', text: 'At 5 strikes your seat is paused for a week. Strikes drop off after 30 days.', tone: 'bad' };
  if (points >= 2) return { level: 2, title: 'Warning', text: 'Please be at your stop on time. Two clean weeks remove one strike early.', tone: 'warn' };
  if (points > 0) return { level: 1, title: 'Small slip', text: 'Strikes drop off after 30 days. Two clean weeks remove one early.', tone: 'info' };
  return { level: 0, title: 'Great record', text: 'On time every time. A month with under 3 strikes and the fee paid on time is a clean month.', tone: 'good' };
}

/** A strike can be appealed once, while it still counts. */
export function canAppeal(strike: Pick<Strike, 'status' | 'points' | 'appeal_reason'>) {
  return strike.status === 'active' && Number(strike.points) > 0 && !strike.appeal_reason;
}

/**
 * A month is "clean" when the student had fewer than CLEAN_MONTH_MAX_STRIKES
 * counted strike points in it (3 strikes lose it, per the ladder)
 * and paid that month's fee by the due day.
 */
/** At this many strikes in a month the clean-month reward is lost. */
export const CLEAN_MONTH_MAX_STRIKES = 3;

export function isCleanMonth(strikes: Pick<Strike, 'strike_date' | 'points' | 'status'>[], month: string, paidOn: string | null, dueDay: number) {
  const prefix = month.slice(0, 7);
  const points = strikes.filter((s) => s.strike_date.startsWith(prefix)).reduce((sum, s) => sum + countedPoints(s), 0);
  if (points >= CLEAN_MONTH_MAX_STRIKES || !paidOn) return false;
  // Paid before the month started, or by the due day of that month.
  if (paidOn.slice(0, 7) < prefix) return true;
  return paidOn.slice(0, 7) === prefix && Number(paidOn.slice(8, 10)) <= dueDay;
}

const dayNumber = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000;

/**
 * Points that count on `today`, the same way the database works them out
 * (student_strike_points): forgiven ones don't count, each counts for 30
 * days, and one comes off after 14 days with no new counted strike.
 */
export function rollingPoints(strikes: Pick<Strike, 'strike_date' | 'points' | 'status'>[], today: string) {
  const now = dayNumber(today);
  const live = strikes.filter((s) => {
    const age = now - dayNumber(s.strike_date);
    return age >= 0 && age < 30 && countedPoints(s) > 0;
  });
  if (!live.length) return 0;
  const total = live.reduce((sum, s) => sum + countedPoints(s), 0);
  const recent = live.some((s) => now - dayNumber(s.strike_date) < 14);
  return Math.max(0, total - (recent ? 0 : 1));
}

const isoOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

/** Why a strike of this kind was given, in the rider's words. */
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

/**
 * When each counted strike stops counting (30 days after it), and when the
 * rider can take one off early by staying strike-free for 14 days, matching
 * rollingPoints / student_strike_points.
 */
export function strikeOutlook(strikes: Pick<Strike, 'id' | 'strike_date' | 'points' | 'status'>[], today: string) {
  const now = dayNumber(today);
  const live = strikes
    .filter((s) => {
      const age = now - dayNumber(s.strike_date);
      return age >= 0 && age < 30 && countedPoints(s) > 0;
    })
    .sort((a, b) => a.strike_date.localeCompare(b.strike_date));
  const clearsOn = new Map(strikes.map((s) => [s.id, isoOf(dayNumber(s.strike_date) + 30)]));
  if (!live.length) return { clearsOn, nextClear: null, earlyOn: null, earlyDone: false };
  const latest = dayNumber(live[live.length - 1].strike_date);
  const earlyDone = now - latest >= 14;
  const earlyDay = latest + 14;
  const nextClear = isoOf(dayNumber(live[0].strike_date) + 30);
  return {
    clearsOn,
    nextClear,
    earlyOn: earlyDone ? null : isoOf(earlyDay),
    earlyDone,
  };
}
