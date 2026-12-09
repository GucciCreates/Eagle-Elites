'use client';

import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser side of trip alerts: registers public/sw.js, asks for permission,
 * subscribes with the server's VAPID key and saves the subscription to
 * `push_subscriptions` (own rows only, by RLS).
 */

export type PushState =
  /** No VAPID key configured on the server. */
  | 'not-set-up'
  /** This browser can't do push. */
  | 'unsupported'
  /** iPhone/iPad Safari: push only works once the app is on the home screen. */
  | 'needs-install'
  /** The rider blocked notifications for this site. */
  | 'blocked'
  | 'off'
  | 'on';

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

export function isIos(userAgent: string, maxTouchPoints = 0) {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

export function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** The VAPID public key (base64url) as the bytes `pushManager.subscribe` wants. */
export function keyToBytes(base64url: string) {
  const padded = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function supported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function registration() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
}

/** Where this phone stands, without asking the rider anything. */
export async function pushState(): Promise<PushState> {
  if (!VAPID_PUBLIC_KEY) return 'not-set-up';
  if (isIos(navigator.userAgent, navigator.maxTouchPoints) && !isStandalone()) return 'needs-install';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Asks for permission (must follow a tap), subscribes and saves this phone. */
export async function turnOnPush(supabase: SupabaseClient, userId: string): Promise<PushState | 'error'> {
  if (!VAPID_PUBLIC_KEY) return 'not-set-up';
  if (!supported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'blocked';
  if (permission !== 'granted') return 'off';
  try {
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return 'error';
    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        user_agent: navigator.userAgent.slice(0, 300),
      },
      { onConflict: 'endpoint' },
    );
    return error ? 'error' : 'on';
  } catch {
    return 'error';
  }
}

/** Stops alerts on this phone and forgets it on the server. */
export async function turnOffPush(supabase: SupabaseClient): Promise<PushState | 'error'> {
  try {
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
    return 'off';
  } catch {
    return 'error';
  }
}
