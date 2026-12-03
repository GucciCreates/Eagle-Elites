import { addDays } from '@/lib/date/pakistan';

export const SKIP_DAYS_AHEAD = 14;

/** Days from tomorrow, for the "not riding" picker. Tomorrow locks at the cutoff. */
export function skipWindow(today: string, nowHHMM: string, cutoff: string) {
  return Array.from({ length: SKIP_DAYS_AHEAD }, (_, index) => {
    const date = addDays(today, index + 1);
    return { date, locked: index === 0 && nowHHMM >= cutoff };
  });
}
