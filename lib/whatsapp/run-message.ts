import { formatTime12 } from '@/lib/time-options';
import type { TripLeg } from '@/lib/ops/trip-messages';

export type RideForMessage = { leg: TripLeg; time: string | null; van: string | null; driver: string | null; contact: string | null };

/**
 * The approved "your van" template has one slot each for the day, van, driver
 * and phone. Both rides go in one message: the return is only named apart
 * when it has another van or driver.
 */
export function rideMessage(name: string | null, day: string, rides: RideForMessage[]): string[] {
  const morning = rides.find((ride) => ride.leg === 'morning');
  const evening = rides.find((ride) => ride.leg === 'evening');
  const times = [morning?.time ? `pickup ${formatTime12(morning.time)}` : '', evening?.time ? `return ${formatTime12(evening.time)}` : ''].filter(Boolean).join(', ');
  const both = (pick: (ride: RideForMessage) => string | null) => {
    const [out, back] = [morning ? pick(morning) : null, evening ? pick(evening) : null];
    if (out && back && out !== back) return `${out} (return ${back})`;
    return out || back || '-';
  };
  return [name?.trim() || 'Student', times ? `${day} (${times})` : day, both((ride) => ride.van), both((ride) => ride.driver), both((ride) => ride.contact)];
}
