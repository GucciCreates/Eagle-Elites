'use client';

import { useEffect, useRef } from 'react';

/** Away longer than this, riders lost sight of the van. */
const AWAY_MS = 90_000;

/**
 * Keeps the phone's screen on while `active` (a shift is live). A web page gets
 * no location once the screen locks or another app covers it, so without this
 * the van would stop on every rider's map a minute into the trip. Phones that
 * refuse (low battery, old software) carry on as before. `onReturn` runs when
 * the driver comes back after the page was away long enough to matter.
 */
export function useKeepAwake({ active, onReturn }: { active: boolean; onReturn: () => void }) {
  const back = useRef(onReturn);
  useEffect(() => {
    back.current = onReturn;
  });

  useEffect(() => {
    if (!active) return;
    let off = false;
    let lock: WakeLockSentinel | null = null;
    let hiddenAt: number | null = document.visibilityState === 'hidden' ? Date.now() : null;
    const hold = () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      navigator.wakeLock
        .request('screen')
        .then((next) => {
          if (off) void next.release().catch(() => undefined);
          else lock = next;
        })
        .catch(() => undefined);
    };
    const changed = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      hold(); // the phone lets go of it whenever the page is hidden
      if (hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS) back.current();
      hiddenAt = null;
    };
    hold();
    document.addEventListener('visibilitychange', changed);
    return () => {
      off = true;
      document.removeEventListener('visibilitychange', changed);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}
