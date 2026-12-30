import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import webpush, { type PushSubscription, type WebPushError } from 'web-push';
import { firebaseAccount, sendToAppPhones } from './app-phones';

/**
 * Free alerts: to the phone app (app-phones.ts) and to browsers that turned them
 * on (Web Push). Browsers need three env vars (see README → Push notifications):
 * NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT.
 */

export type PushPayload = {
  title: string;
  body: string;
  /** Page to open when the notification is tapped. */
  url?: string;
  /** Same tag = the newer notification replaces the older one on the phone. */
  tag?: string;
};

export type PushSummary = { sent: number; failed: number; removed: number; configured: boolean };

/** A "10 minutes away" alert is useless after half an hour. */
const TRIP_TTL = 30 * 60;

type Row = { id: string; endpoint: string; p256dh: string; auth: string };

export function pushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? '';
  const subject = process.env.VAPID_SUBJECT || process.env.NEXT_PUBLIC_SITE_URL || '';
  return publicKey && privateKey && /^(mailto:|https:\/\/)/.test(subject) ? { publicKey, privateKey, subject } : null;
}

/** 404/410 from the push service: the phone unsubscribed or the app was removed. */
export function isGone(error: unknown) {
  const status = (error as Partial<WebPushError> | null)?.statusCode;
  return status === 404 || status === 410;
}

/** Which of these people have a phone or browser that alerts can reach now. */
export async function peopleWithAlerts(service: SupabaseClient, userIds: string[]) {
  const people = new Set<string>();
  const find = async (table: 'app_phones' | 'push_subscriptions') => {
    // A table that isn't there yet has nobody in it.
    const { data } = await service.from(table).select('user_id').in('user_id', userIds).limit(5000);
    for (const row of (data ?? []) as { user_id: string }[]) people.add(row.user_id);
  };
  await Promise.all([firebaseAccount() && find('app_phones'), pushConfig() && find('push_subscriptions')]);
  return people;
}

/** Sends one alert to every phone and browser of these users. Never throws. `ttl`: seconds a phone that is off may still get it. */
export async function sendPushToUsers(service: SupabaseClient, userIds: string[], payload: PushPayload, ttl = TRIP_TTL): Promise<PushSummary> {
  const ids = [...new Set(userIds)].filter(Boolean);
  const [app, web] = await Promise.all([sendToAppPhones(service, ids, payload, ttl), sendToBrowsers(service, ids, payload, ttl)]);
  return { sent: app.sent + web.sent, failed: app.failed + web.failed, removed: app.removed + web.removed, configured: app.configured || web.configured };
}

async function sendToBrowsers(service: SupabaseClient, ids: string[], payload: PushPayload, ttl: number): Promise<PushSummary> {
  const config = pushConfig();
  const summary: PushSummary = { sent: 0, failed: 0, removed: 0, configured: Boolean(config) };
  if (!config || ids.length === 0) return summary;

  const { data, error } = await service.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids);
  // Missing table = migration 20261209030000 not applied yet: nothing to send.
  if (error || !data?.length) return summary;

  const body = JSON.stringify({ ...payload, url: payload.url ?? '/dashboard' });
  const options = {
    vapidDetails: config,
    TTL: ttl,
    urgency: 'high' as const,
    timeout: 8000,
  };
  const gone: string[] = [];
  await Promise.all(
    (data as Row[]).map(async (row) => {
      const subscription: PushSubscription = { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } };
      try {
        await webpush.sendNotification(subscription, body, options);
        summary.sent += 1;
      } catch (sendError) {
        if (isGone(sendError)) gone.push(row.id);
        else summary.failed += 1;
      }
    }),
  );
  if (gone.length) {
    await service.from('push_subscriptions').delete().in('id', gone);
    summary.removed = gone.length;
  }
  return summary;
}
