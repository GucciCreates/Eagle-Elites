'use client';

import { useSyncExternalStore } from 'react';

function listen(changed: () => void) {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
}

/** False when the phone itself says it has no internet. True doesn't promise there is any. */
export const useOnline = () => useSyncExternalStore(listen, () => navigator.onLine, () => true);
