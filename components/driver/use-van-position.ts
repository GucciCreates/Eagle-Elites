'use client';

import { useEffect, useRef, useState } from 'react';
import type { Point } from '@/lib/live-van';

export type VanFix = { point: Point; speedKmh: number | null; accuracy: number | null };
export type GpsState = 'off' | 'on' | 'denied' | 'unavailable';

/** Quiet this long, the phone is asked again: many stop reporting while the van stands still. */
const QUIET_MS = 20_000;
const CHECK_MS = 10_000;
/** One missed reading (a flyover, a tunnel) is not "no location". */
const LOST_MS = 60_000;

/**
 * This phone's position, for the map and for sharing. The phone asks for
 * permission only once it is `wanted` (a tap on Live or on "find me"); a phone
 * that already allowed it is read from the start.
 *
 * Phones drop a page's location watch without saying so: after a call, after
 * another app was open, or once permission changes. So the watch starts again
 * whenever the page is back on screen or the permission changes.
 */
export function useVanPosition({ wanted, onFix }: { wanted: boolean; onFix: (fix: VanFix) => void }) {
  const [allowed, setAllowed] = useState(false);
  const [fix, setFix] = useState<VanFix | null>(null);
  const [state, setState] = useState<GpsState>('off');
  /** Goes up to start the watch afresh. */
  const [round, setRound] = useState(0);
  const handler = useRef(onFix);
  useEffect(() => {
    handler.current = onFix;
  });

  useEffect(() => {
    let off = false;
    let status: PermissionStatus | null = null;
    const changed = () => {
      if (off || !status) return;
      setAllowed(status.state === 'granted');
      setRound((value) => value + 1);
    };
    void navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((answer) => {
        if (off) return;
        status = answer;
        setAllowed(answer.state === 'granted');
        answer.addEventListener?.('change', changed);
      })
      .catch(() => undefined);
    const shown = () => document.visibilityState === 'visible' && setRound((value) => value + 1);
    document.addEventListener('visibilitychange', shown);
    return () => {
      off = true;
      status?.removeEventListener?.('change', changed);
      document.removeEventListener('visibilitychange', shown);
    };
  }, []);

  const watching = wanted || allowed;
  useEffect(() => {
    if (!watching) return;
    if (!('geolocation' in navigator)) {
      const timer = window.setTimeout(() => setState('unavailable'), 0);
      return () => window.clearTimeout(timer);
    }
    let off = false;
    let heardAt = Date.now();
    let asking = false;
    const got = ({ coords }: GeolocationPosition) => {
      asking = false;
      if (off || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
      heardAt = Date.now();
      const next: VanFix = {
        point: { lat: coords.latitude, lng: coords.longitude },
        speedKmh: coords.speed !== null && Number.isFinite(coords.speed) ? Math.min(300, Math.round(coords.speed * 3.6)) : null,
        accuracy: Number.isFinite(coords.accuracy) ? Math.round(coords.accuracy) : null,
      };
      setFix(next);
      setState('on');
      handler.current(next);
    };
    const failed = (error: GeolocationPositionError) => {
      asking = false;
      if (off) return;
      if (error.code === error.PERMISSION_DENIED) setState('denied');
      else setState((was) => (was === 'on' && Date.now() - heardAt < LOST_MS ? was : 'unavailable'));
    };
    const options = { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 };
    const watch = navigator.geolocation.watchPosition(got, failed, options);
    const nudge = window.setInterval(() => {
      if (asking || document.visibilityState === 'hidden' || Date.now() - heardAt < QUIET_MS) return;
      asking = true;
      navigator.geolocation.getCurrentPosition(got, failed, options);
    }, CHECK_MS);
    return () => {
      off = true;
      window.clearInterval(nudge);
      navigator.geolocation.clearWatch(watch);
    };
  }, [round, watching]);

  return { fix, state: watching ? state : 'off' };
}
