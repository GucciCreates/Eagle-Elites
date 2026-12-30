'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { isPageChange, NAV_START } from '@/lib/ui/nav-progress';

/** A page that never arrives (no signal) shouldn't leave the bar hanging. */
const GIVE_UP_MS = 12_000;
const never = () => () => undefined;

/**
 * The thin golden bar along the top. It grows while a page is loading, the
 * first one included, and runs to the end once the page is there.
 */
export default function RouteProgress() {
  const pathname = usePathname();
  // The server's HTML shows it loading; it finishes once the page can be used.
  const ready = useSyncExternalStore(never, () => true, () => false);
  const [trip, setTrip] = useState<{ id: number; from: string } | null>(null);

  useEffect(() => {
    let id = 0;
    let timer = 0;
    const start = (event: Event) => {
      if (!isPageChange((event as CustomEvent<string>).detail, window.location)) return;
      id += 1;
      const from = window.location.pathname;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setTrip(null), GIVE_UP_MS);
      // Next calls this while it is rendering the change; wait for our turn.
      queueMicrotask(() => setTrip({ id, from }));
    };
    window.addEventListener(NAV_START, start);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(NAV_START, start);
    };
  }, []);

  const loading = trip ? trip.from === pathname : !ready;
  return (
    <div key={trip?.id ?? 0} aria-hidden="true" data-state={loading ? 'loading' : 'done'} className="ee-route-bar">
      <span />
    </div>
  );
}
