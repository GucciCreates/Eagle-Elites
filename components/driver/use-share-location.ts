'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GpsState, VanFix } from '@/components/driver/use-van-position';
import { shouldSend, type Point } from '@/lib/live-van';
import type { TripLeg } from '@/lib/ops/trip-messages';

export type ShareState = 'off' | 'finding' | 'on' | 'denied' | 'unavailable';

/**
 * While a shift is live, shares the van's position with its riders (one row,
 * overwritten; no history). When the shift ends or the driver turns Live off,
 * the row is removed. Positions are sent at most every 8 seconds, and only if
 * the van moved, or every 30 seconds otherwise.
 */
export function useShareLocation({ supabase, driverId, leg, active, fix, gps }: { supabase: SupabaseClient; driverId: string | null; leg: TripLeg; active: boolean; fix: VanFix | null; gps: GpsState }): ShareState {
  const [seen, setSeen] = useState(false);
  const last = useRef<{ point: Point; at: number } | null>(null);
  const shared = useRef(false);

  useEffect(() => {
    if (!driverId || active || !shared.current) return;
    shared.current = false;
    last.current = null;
    // A Supabase call is only sent once something waits for it: keep the then().
    void supabase.from('van_locations').delete().eq('driver_id', driverId).then(() => setSeen(false));
  }, [active, driverId, supabase]);

  useEffect(() => {
    if (!driverId || !active || !fix) return;
    const now = Date.now();
    if (!shouldSend(last.current, fix.point, now)) return;
    last.current = { point: fix.point, at: now };
    shared.current = true;
    void supabase
      .from('van_locations')
      .upsert(
        {
          driver_id: driverId,
          trip_date: new Date().toISOString().slice(0, 10), // replaced by the server
          leg,
          latitude: Number(fix.point.lat.toFixed(6)),
          longitude: Number(fix.point.lng.toFixed(6)),
          accuracy_m: fix.accuracy,
          speed_kmh: fix.speedKmh,
        },
        { onConflict: 'driver_id' },
      )
      .then(({ error }) => {
        // Say "students can see the van" only once a position has arrived.
        if (!error) setSeen(true);
        else last.current = null; // try again with the next reading
      });
  }, [active, driverId, fix, leg, supabase]);

  if (!active) return 'off';
  if (gps === 'denied') return 'denied';
  if (seen) return 'on';
  return gps === 'unavailable' ? 'unavailable' : 'finding';
}
