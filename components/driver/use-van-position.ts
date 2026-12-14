'use client';

import { useEffect, useRef, useState } from 'react';
import type { Point } from '@/lib/live-van';

export type VanFix = { point: Point; speedKmh: number | null; accuracy: number | null };
export type GpsState = 'off' | 'on' | 'denied' | 'unavailable';

/**
 * This phone's position, for the map and for sharing. The phone asks for
 * permission only once it is `wanted` (a tap on Live or on "find me"); a phone
 * that already allowed it is read from the start.
 */
export function useVanPosition({ wanted, onFix }: { wanted: boolean; onFix: (fix: VanFix) => void }) {
  const [allowed, setAllowed] = useState(false);
  const [fix, setFix] = useState<VanFix | null>(null);
  const [state, setState] = useState<GpsState>('off');
  const handler = useRef(onFix);
  useEffect(() => {
    handler.current = onFix;
  });

  useEffect(() => {
    let off = false;
    void navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((answer) => !off && setAllowed(answer.state === 'granted'))
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, []);

  const watching = wanted || allowed;
  useEffect(() => {
    if (!watching) return;
    if (!('geolocation' in navigator)) {
      const timer = window.setTimeout(() => setState('unavailable'), 0);
      return () => window.clearTimeout(timer);
    }
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const next: VanFix = {
          point: { lat: coords.latitude, lng: coords.longitude },
          speedKmh: coords.speed !== null && Number.isFinite(coords.speed) ? Math.min(300, Math.round(coords.speed * 3.6)) : null,
          accuracy: Number.isFinite(coords.accuracy) ? Math.round(coords.accuracy) : null,
        };
        setFix(next);
        setState('on');
        handler.current(next);
      },
      (error) => setState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [watching]);

  return { fix, state: watching ? state : 'off' };
}
