'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Icon from '@/components/ui/icons';

/** What being offline means in each app. Only the driver app keeps taps and sends them later. */
const TEXT = {
  driver: {
    off: 'Keep going: your taps are saved on this phone and go out by themselves.',
    sending: (count: number) => `Sending ${count} saved tap${count === 1 ? '' : 's'} to the office…`,
    back: 'All your taps have reached the office.',
  },
  student: { off: 'You’re seeing your last loaded schedule. Changes can’t be saved until you’re back online.', back: 'You can make changes again.' },
  admin: { off: 'You’re seeing the last loaded numbers. Changes can’t be saved until you’re back online.', back: 'You can make changes again.' },
} as const;

const BACK_MS = 4500;

function watchConnection(changed: () => void) {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
}

/** True while the phone or computer says it has a connection. */
export function useOnline() {
  return useSyncExternalStore(watchConnection, () => navigator.onLine, () => true);
}

/**
 * A calm gold note while there is no internet, then a short green one when it
 * returns. `waiting` is the driver app's taps that haven't been sent yet: the
 * green note says so until they have.
 */
export default function ConnectionBanner({ app, online, waiting = 0, className = '' }: { app: keyof typeof TEXT; online: boolean; waiting?: number; className?: string }) {
  // Only someone who was offline hears that they're back.
  const [seen, setSeen] = useState({ online: true, back: false });
  if (seen.online !== online) setSeen({ online, back: online });

  const { back } = seen;
  useEffect(() => {
    if (!back || waiting > 0) return;
    const timer = window.setTimeout(() => setSeen((now) => ({ ...now, back: false })), BACK_MS);
    return () => window.clearTimeout(timer);
  }, [back, waiting]);

  const sending = app === 'driver' && waiting > 0;
  return (
    <div role="status" aria-live="polite">
      {(!online || back) && (
        <p key={String(online)} data-app={app} data-online={online} className={`ee-net ee-enter ${className}`}>
          <Icon name={online ? (sending ? 'clock' : 'check') : 'bolt'} size={20} className="mt-px shrink-0" />
          <span>
            <strong>{online ? 'Back online' : 'Weak or no internet'}</strong> —{' '}
            {!online ? TEXT[app].off : sending ? TEXT.driver.sending(waiting) : TEXT[app].back}
          </span>
        </p>
      )}
    </div>
  );
}
