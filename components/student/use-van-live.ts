'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Point } from '@/lib/live-van';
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
};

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
  const [van, setVan] = useState<VanRow | null>(demo ? DEMO_VAN : null);
  const [stop, setStop] = useState<Point | null>(demo ? DEMO_STOP : null);
  const [trail, setTrail] = useState<Point[]>(demo ? DEMO_TRAIL : []);
  const [now, setNow] = useState(() => Date.now());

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
    const load = () =>
      void supabase
        .from('van_locations')
        .select('latitude, longitude, speed_kmh, updated_at')
        .eq('driver_id', driverId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (cancelled) return;
          const row = error || !data ? null : { ...(data as VanRow), latitude: Number(data.latitude), longitude: Number(data.longitude) };
          setVan(row);
          if (row) setTrail((trail) => extendTrail(trail, { lat: row.latitude, lng: row.longitude }));
          setNow(Date.now());
        });
    load();
    const timer = window.setInterval(load, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [active, demo, driverId, supabase]);

  const point = active && van ? { lat: van.latitude, lng: van.longitude } : null;
  return { van: active ? van : null, point, stop, trail: active ? trail : [], now };
}
