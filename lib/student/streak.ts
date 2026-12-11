import { countedPoints, type Strike } from '@/lib/punctuality';

export type RideDay = { date: string; status: 'present' | 'absent' | null };

/**
 * Clean rides in a row, counting back from today: days the rider was marked
 * present with no strike that day. An absence or a counted strike ends the
 * streak; days nobody marked (or still to come) are skipped, not counted.
 */
export function rideStreak(rides: RideDay[], strikes: Pick<Strike, 'strike_date' | 'points' | 'status'>[], today: string) {
  const struck = new Set(strikes.filter((strike) => countedPoints(strike) > 0).map((strike) => strike.strike_date));
  const marked = rides.filter((ride) => ride.date <= today && ride.status !== null).sort((a, b) => (a.date < b.date ? 1 : -1));
  let streak = 0;
  for (const ride of marked) {
    if (ride.status !== 'present' || struck.has(ride.date)) break;
    streak += 1;
  }
  // A strike on a day with no ride (a late cancel, say) also ends it.
  const lastStrike = [...struck].filter((date) => date <= today).sort().pop();
  if (lastStrike) streak = Math.min(streak, marked.filter((ride) => ride.date > lastStrike && ride.status === 'present').length);
  return streak;
}

/** How far through the month today is (1 on the last day). */
export function monthProgress(today: string) {
  const [year, month, day] = today.split('-').map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { day, days, left: days - day, fraction: day / days };
}
