import { formatPoints, ladderStep, STRIKE_LABELS, type StrikeKind } from '@/lib/punctuality';
import { formatPkr } from '@/lib/money';

/** WhatsApp template parameters can't hold new lines or long runs of spaces. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * The private note a student gets the night after a new strike, following
 * the agreed ladder: friendly at 1, a warning at 2, the clean-month reward
 * gone at 3, and a week's pause plus an office call at 5.
 */
export function strikeNotice({ name, kinds, date, points }: { name: string | null; kinds: StrikeKind[]; date: string; points: number }) {
  const first = (name ?? '').trim().split(/\s+/)[0] || 'there';
  const what = [...new Set(kinds)].map((kind) => STRIKE_LABELS[kind].toLowerCase()).join(' and ');
  const total = formatPoints(points);
  const step = ladderStep(points).level;
  const base = `Hi ${first}, Eagle Elites here. On ${shortDay(date)} we noted: ${what}. You now have ${total} strike${points === 1 ? '' : 's'} (only you and the office can see this).`;
  const appeal = 'If this is wrong, tap Appeal in the app under Home › My record.';

  if (step >= 5) {
    return {
      title: 'About your seat',
      message: oneLine(`${base} At 5 strikes your seat is paused for a week and the office will call you. ${appeal}`),
    };
  }
  if (step >= 3) {
    return {
      title: 'Strike warning',
      message: oneLine(`${base} 3 strikes in a month lose the clean-month reward. At 5 strikes your seat is paused for a week. ${appeal}`),
    };
  }
  if (step >= 2) {
    return {
      title: 'Strike warning',
      message: oneLine(`${base} Please be at your stop on time. Two clean weeks remove one strike early. ${appeal}`),
    };
  }
  return {
    title: 'A quick reminder',
    message: oneLine(`${base} No problem this time: strikes drop off after 30 days. ${appeal}`),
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
  /** Riders who keep missing the van (Students › absence alerts). */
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
  if (numbers.unplaced > 0) parts.push(`${numbers.unplaced} without a seat, check Plan.`);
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
  strikes: number;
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
    `${week.rides} ride${week.rides === 1 ? '' : 's'}, ${week.noShows} no-show${week.noShows === 1 ? '' : 's'}, ${week.strikes} new strike${week.strikes === 1 ? '' : 's'}.`,
    week.ratings ? `Rating ${week.avgRating?.toFixed(1)}★ from ${week.ratings}.` : 'No ride ratings.',
    week.problems ? `${week.problems} road problem${week.problems === 1 ? '' : 's'} reported.` : '',
    `Money: ${pkrShort(week.collected)} in, ${pkrShort(week.spent)} van costs.`,
    week.unpaid ? `${week.unpaid} student${week.unpaid === 1 ? '' : 's'} still unpaid.` : 'Everyone has paid.',
    week.waitingApplications ? `${week.waitingApplications} application${week.waitingApplications === 1 ? '' : 's'} waiting.` : '',
    week.leaving ? `${week.leaving} student${week.leaving === 1 ? '' : 's'} said they are leaving, see Messages.` : '',
  ];
  return { title: 'Your week', message: oneLine(parts.filter(Boolean).join(' ')) };
}
