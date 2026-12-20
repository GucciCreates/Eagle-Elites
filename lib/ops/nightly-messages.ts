import { CALL_BELOW, FULL_SCORE, scoreWarning, STRIKE_LABELS, type StrikeKind } from '@/lib/punctuality';
import { formatPkr } from '@/lib/money';

/** WhatsApp template parameters can't hold new lines or long runs of spaces. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * The private note a student gets the night after losing points: friendly at
 * first, a warning under 70, and a call from the office under 50.
 */
export function scoreNotice({ name, kinds, date, lost, score }: { name: string | null; kinds: StrikeKind[]; date: string; lost: number; score: number }) {
  const first = (name ?? '').trim().split(/\s+/)[0] || 'there';
  const what = [...new Set(kinds)].map((kind) => STRIKE_LABELS[kind].toLowerCase()).join(' and ');
  const warning = scoreWarning(score);
  const month = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-PK', { month: 'long', timeZone: 'UTC' });
  const base = `Hi ${first}, Eagles Elite here. On ${shortDay(date)} we noted: ${what} (-${lost} points). Your ${month} score is now ${score} out of ${FULL_SCORE} (only you and the office can see this).`;
  const appeal = 'If this is wrong, tap Appeal in the app under Home › My record.';
  return {
    title: score < CALL_BELOW ? 'About your score' : warning ? 'Your score is getting low' : 'A quick reminder',
    message: oneLine(`${base} ${warning ? `${warning.title}. ${warning.text}` : 'No problem this time: everyone starts again at 100 on the 1st.'} ${appeal}`),
  };
}

export type SummaryNumbers = {
  date: string;
  planned: boolean;
  holiday: string | null;
  riders: number;
  vans: number;
  unplaced: number;
  noShowsToday: number;
  /** Riders who keep missing the van (Attendance › Booked but didn’t come). */
  repeatAbsent?: number;
  /** Crashes recorded today (Insights › App errors). */
  appErrors?: number;
  waiting: { label: string; count: number }[];
};

/** The owner's nightly summary, as one WhatsApp message. */
export function dailySummary(numbers: SummaryNumbers) {
  const day = shortDay(numbers.date);
  const parts: string[] = [];
  if (numbers.holiday) parts.push(`${day}: no service (${numbers.holiday}).`);
  else if (numbers.riders === 0) parts.push(`${day}: no trips planned yet${numbers.planned ? '' : ' (auto-plan is off)'}.`);
  else parts.push(`${day}: ${numbers.riders} rider${numbers.riders === 1 ? '' : 's'} in ${numbers.vans} van${numbers.vans === 1 ? '' : 's'}.`);
  if (numbers.unplaced > 0) parts.push(`${numbers.unplaced} without a seat, check Board and Plan.`);
  parts.push(`Today: ${numbers.noShowsToday} no-show${numbers.noShowsToday === 1 ? '' : 's'}.`);
  if (numbers.appErrors) parts.push(`${numbers.appErrors} app error${numbers.appErrors === 1 ? '' : 's'} today, see Insights.`);
  if (numbers.repeatAbsent) parts.push(`${numbers.repeatAbsent} rider${numbers.repeatAbsent === 1 ? ' keeps' : 's keep'} missing the van, worth a call.`);
  const waiting = numbers.waiting.filter((item) => item.count > 0);
  parts.push(waiting.length ? `Waiting on you: ${waiting.map((item) => `${item.count} ${item.label}`).join(', ')}.` : 'Nothing waiting on you.');
  return { title: 'Tonight’s summary', message: oneLine(parts.join(' ')) };
}

export type WeekNumbers = {
  from: string;
  to: string;
  rides: number;
  noShows: number;
  /** Times a student lost points. */
  slips: number;
  avgRating: number | null;
  ratings: number;
  problems: number;
  collected: number;
  spent: number;
  unpaid: number;
  waitingApplications: number;
  leaving: number;
};

const pkrShort = formatPkr;

/** The owner's Monday-night WhatsApp: the last 7 days in one message. */
export function weeklyDigest(week: WeekNumbers) {
  const parts = [
    `Week ${shortDay(week.from)} to ${shortDay(week.to)}:`,
    `${week.rides} ride${week.rides === 1 ? '' : 's'}, ${week.noShows} no-show${week.noShows === 1 ? '' : 's'}, points lost ${week.slips} time${week.slips === 1 ? '' : 's'}.`,
    week.ratings ? `Rating ${week.avgRating?.toFixed(1)}★ from ${week.ratings}.` : 'No ride ratings.',
    week.problems ? `${week.problems} road problem${week.problems === 1 ? '' : 's'} reported.` : '',
    `Money: ${pkrShort(week.collected)} in, ${pkrShort(week.spent)} van costs.`,
    week.unpaid ? `${week.unpaid} student${week.unpaid === 1 ? '' : 's'} with a fee due.` : 'No fees are due.',
    week.waitingApplications ? `${week.waitingApplications} application${week.waitingApplications === 1 ? '' : 's'} waiting.` : '',
    week.leaving ? `${week.leaving} student${week.leaving === 1 ? '' : 's'} said they are leaving, see Messages.` : '',
  ];
  return { title: 'Your week', message: oneLine(parts.filter(Boolean).join(' ')) };
}

/** The owner's 8 PM warning when tomorrow's shifts need a look before the 9:30 PM plan goes out. */
export function eveningWarning({ date, shifts, names }: { date: string; shifts: number; names?: string[] }) {
  const day = shortDay(date);
  const sample = (names ?? []).filter(Boolean).slice(0, 3).join(', ');
  const list = sample ? ` (${sample}${names && names.length > 3 ? '…' : ''})` : '';
  return {
    title: 'Shifts need a look',
    message: oneLine(`${shifts} shift${shifts === 1 ? '' : 's'} for ${day}${list} need${shifts === 1 ? 's' : ''} a look before the 9:30 PM plan goes out. Open Today › Board to check.`),
  };
}
