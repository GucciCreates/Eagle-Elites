import { weekdayOf } from '@/lib/date/pakistan';

type Ride = { day_of_week: string; arrival_time: string; departure_time: string; pickup_point_id?: string | null };

/**
 * "Same as this week": which of next week's days can take this week's ride
 * for the same weekday. Skips days already booked, no-service days, days the
 * rider isn't riding, days whose pickup has closed, and days where that time
 * isn't offered (those are listed so the rider can pick another).
 */
export function copyableDays<T extends Ride>({
  source,
  target,
  dates,
  isHoliday,
  isOff,
  isOpen,
  offers,
}: {
  source: T[];
  target: Ride[];
  dates: string[];
  isHoliday: (date: string) => boolean;
  isOff: (date: string) => boolean;
  isOpen: (date: string) => boolean;
  offers: (date: string, pickup: string, dropoff: string, ride: T) => boolean;
}) {
  const copy: { date: string; ride: T }[] = [];
  const notOffered: string[] = [];
  for (const date of dates) {
    const day = weekdayOf(date);
    const ride = source.find((row) => row.day_of_week === day);
    if (!ride || target.some((row) => row.day_of_week === day)) continue;
    if (isHoliday(date) || isOff(date) || !isOpen(date)) continue;
    if (!offers(date, ride.arrival_time, ride.departure_time, ride)) {
      notOffered.push(date);
      continue;
    }
    copy.push({ date, ride });
  }
  return { copy, notOffered };
}
