'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { shouldSend, type Point } from '@/lib/live-van';
import type { TripLeg } from '@/lib/ops/trip-messages';

export type ShareState = 'off' | 'on' | 'denied' | 'unavailable';

/**
 * While a trip is running, shares the van's position with today's riders
 * (one row, overwritten; no history). When the trip ends the row is removed.
 * Positions are sent at most every 8 seconds, and only if the van moved, or
 * every 30 seconds otherwise.
 */
export function useShareLocation({ supabase, driverId, leg, active }: { supabase: SupabaseClient; driverId: string | null; leg: TripLeg; active: boolean }) {
  const [state, setState] = useState<ShareState>('off');
  const last = useRef<{ point: Point; at: number } | null>(null);
  const shared = useRef(false);

  useEffect(() => {
    if (!driverId) return;
    if (!active) {
      if (shared.current) {
        shared.current = false;
        last.current = null;
        // A Supabase call is only sent once something waits for it: keep the then().
        void supabase.from('van_locations').delete().eq('driver_id', driverId).then(() => undefined);
      }
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      const timer = window.setTimeout(() => setState('unavailable'), 0);
      return () => window.clearTimeout(timer);
    }
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        const now = Date.now();
        if (!shouldSend(last.current, point, now)) return;
        last.current = { point, at: now };
        shared.current = true;
        const speed = position.coords.speed;
        void supabase
          .from('van_locations')
          .upsert(
            {
              driver_id: driverId,
              trip_date: new Date().toISOString().slice(0, 10), // replaced by the server
              leg,
              latitude: Number(point.lat.toFixed(6)),
              longitude: Number(point.lng.toFixed(6)),
              accuracy_m: Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null,
              speed_kmh: speed !== null && Number.isFinite(speed) ? Math.min(300, Math.round(speed * 3.6)) : null,
            },
            { onConflict: 'driver_id' },
          )
          .then(({ error }) => {
            // Say "students can see the van" only once a position has arrived.
            if (!error) setState('on');
            else last.current = null; // try again with the next reading
          });
      },
      (error) => setState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [active, driverId, leg, supabase]);

  return active ? state : 'off';
}
