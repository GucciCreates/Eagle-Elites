/**
 * Registers the service worker (public/sw.js) so the driver and student apps
 * open with no signal. Production only: in development the cache would keep
 * serving old code. Push alerts register the same worker (lib/push/client.ts).
 */
export function registerOfflineShell() {
  if (process.env.NODE_ENV !== 'production' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
}

/** On sign-out: forget the kept app pages. */
export function clearOfflineShell() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.controller?.postMessage({ type: 'clear-shell' });
}
