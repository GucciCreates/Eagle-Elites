/* Eagles Elite service worker.
   1. Offline app shell: the driver and student apps open with no signal. Their
      pages are fetched from the network first and kept as a fallback; the
      build's JS and CSS (/_next/static, named by content, never changed) are
      served from the cache once seen. Data is never cached here: the apps keep
      their own copy of the day (localStorage) and queue what they do offline.
   2. Trip alerts sent by the server (lib/push/send.ts), opening the app when
      one is tapped. */

const SHELL = 'ee-shell-v1';
const STATIC = 'ee-static-v1';
const SHELL_PAGES = ['/driver/dashboard', '/dashboard'];
const STATIC_MAX = 400;
const NETWORK_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
  // Keep the two app pages ready for the first offline open.
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => Promise.all(SHELL_PAGES.map((page) => fetch(page, { credentials: 'same-origin' }).then((res) => (keepable(res) ? cache.put(page, res) : undefined)).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith('ee-') && name !== SHELL && name !== STATIC).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

/** A real page or file: not an error, not a redirect to the sign-in page. */
function keepable(res) {
  return Boolean(res && res.ok && !res.redirected && res.type === 'basic');
}

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - STATIC_MAX)).map((key) => cache.delete(key)));
}

async function staticFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (keepable(res)) {
    await cache.put(request, res.clone());
    void trim(cache);
  }
  return res;
}

async function pageNetworkFirst(request, page) {
  const cache = await caches.open(SHELL);
  const network = fetch(request).then(async (res) => {
    if (keepable(res)) await cache.put(page, res.clone());
    return res;
  });
  // A slow network (one bar) falls back to the kept page after a few seconds.
  const slow = new Promise((resolve) => setTimeout(() => resolve(null), NETWORK_WAIT_MS));
  try {
    const first = await Promise.race([network, slow]);
    if (first) return first;
    const kept = await cache.match(page);
    return kept || (await network);
  } catch {
    const kept = await cache.match(page);
    if (kept) return kept;
    throw new Error('offline');
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(staticFirst(request));
    return;
  }
  if (request.mode === 'navigate') {
    const page = SHELL_PAGES.find((path) => url.pathname === path);
    if (page) event.respondWith(pageNetworkFirst(request, page));
  }
});

/* Signing out clears the kept pages. */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'clear-shell') event.waitUntil(caches.delete(SHELL));
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Eagles Elite', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Eagles Elite';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag,
      renotify: Boolean(data.tag),
      vibrate: [120, 60, 120],
      data: { url: data.url || '/dashboard' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/dashboard', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.location.origin));
      if (open) {
        open.navigate(target).catch(() => undefined);
        return open.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
