'use client';

import { everyWhileVisible } from '@/lib/visible-interval';
import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isPlace, type Point } from '@/lib/live-van';
import { extendTrail } from '@/lib/student/trail-map';

export type VanRow = { latitude: number; longitude: number; speed_kmh: number | null; updated_at: string };

export type VanLive = {
  van: VanRow | null;
  /** The van's position, when the driver is sharing. */
  point: Point | null;
  /** The rider's stop on the map, when the office has placed it. */
  stop: Point | null;
  /** Where the van has been since this page opened (oldest first). */
  trail: Point[];
  /** When the position was last fetched, for "updated 1 min ago". */
  now: number;
  /** The demo's made-up van: never worth a paid map. */
  sample?: boolean;
};

/** The database hides a position this old from riders; a phone without signal does the same. */
const GONE_MS = 10 * 60_000;

// The demo's van, two sectors from G-11 Markaz on its way to NUST.
const DEMO_TRAIL: Point[] = [
  { lat: 33.6852, lng: 73.0215 },
  { lat: 33.6818, lng: 73.0188 },
  { lat: 33.6789, lng: 73.0117 },
  { lat: 33.6752, lng: 73.0092 },
];
const DEMO_VAN: VanRow = { latitude: 33.6752, longitude: 73.0092, speed_kmh: 28, updated_at: new Date().toISOString() };
const DEMO_STOP: Point = { lat: 33.669, lng: 72.998 };

/**
 * Today's van position for the rider, polled every 15 seconds while `active`
 * (the trip is running). One poller feeds both the trip card's mini map and
 * the "Where's my van" card.
 */
export function useVanLive({
  supabase,
  demo,
  driverId,
  stopId,
  active,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  driverId: string | null;
  stopId: string | null;
  active: boolean;
}): VanLive {
  const [van, setVan] = useState<(VanRow & { driverId?: string; /** When this phone last got it, by this phone's own clock. */ heardAt?: number }) | null>(demo ? DEMO_VAN : null);
  const [stop, setStop] = useState<Point | null>(demo ? DEMO_STOP : null);
  const [trail, setTrail] = useState<Point[]>(demo ? DEMO_TRAIL : []);
  const [now, setNow] = useState(() => Date.now());
  const trailOf = useRef<string | null>(null);

  useEffect(() => {
    if (demo || !stopId || !active) return;
    void supabase
      .from('pickup_points')
      .select('latitude, longitude')
      .eq('id', stopId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!error && data?.latitude != null && data?.longitude != null) setStop({ lat: Number(data.latitude), lng: Number(data.longitude) });
      });
  }, [active, demo, stopId, supabase]);

  useEffect(() => {
    if (demo || !driverId || !active) return;
    let cancelled = false;
    let asked = 0;
    let shown = 0;
    const load = () => {
      const mine = ++asked;
      void supabase
        .from('van_locations')
        .select('latitude, longitude, speed_kmh, updated_at')
        .eq('driver_id', driverId)
        .maybeSingle()
        .then(({ data, error }) => {
          // On a weak signal an old answer can arrive after a newer one.
          if (cancelled || mine < shown) return;
          shown = mine;
          setNow(Date.now());
          // No answer is not "no van": keep the last place, which now says how old it is.
          if (error) return;
          const row = data ? { ...(data as VanRow), latitude: Number(data.latitude), longitude: Number(data.longitude) } : null;
          const point = row && { lat: row.latitude, lng: row.longitude };
          if (row && !isPlace(point)) return;
          setVan(row && { ...row, driverId, heardAt: Date.now() });
          const sameVan = trailOf.current === driverId;
          if (point) setTrail((trail) => extendTrail(sameVan ? trail : [], point));
          trailOf.current = driverId;
        });
    };
    load();
    const stop = everyWhileVisible(load, 15_000);
    window.addEventListener('online', load);
    return () => {
      cancelled = true;
      stop();
      window.removeEventListener('online', load);
    };
  }, [active, demo, driverId, supabase]);

  // The return can be another van: never show the morning's for it.
  // Nor one this phone hasn't been able to refresh for ten minutes.
  const fresh = demo || now - (van?.heardAt ?? 0) < GONE_MS;
  const mine = active && fresh && (demo || van?.driverId === driverId) ? van : null;
  const point = mine ? { lat: mine.latitude, lng: mine.longitude } : null;
  return { van: mine, point, stop, trail: mine ? trail : [], now, sample: demo };
}
