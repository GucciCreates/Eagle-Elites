'use client';

import { createClient } from '@/lib/supabase/client';
import { looksOffline } from '@/lib/offline';

/** `told`: riders reached. `sent`/`notified`: WhatsApps sent. `pushed`: phone notifications sent. */
export type DriverApiResult = { ok: boolean; error?: string; notified?: number; sent?: number; pushed?: number; told?: number; reason?: string;
  /** HTTP status; 0 when the request never got through. */
  status: number;
};

/** Calls a driver API route with the signed-in driver's session. */
export async function driverApi(path: '/api/driver/trip-status' | '/api/driver/notify-student', body: unknown): Promise<DriverApiResult> {
  try {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return { ok: false, status: 401, error: 'Please sign in again.' };
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    });
    return { ...((await res.json()) as Omit<DriverApiResult, 'status'>), status: res.status };
  } catch {
    return { ok: false, status: 0, error: 'No connection. Try again when you have signal.' };
  }
}

/** True when a failed request looks like lost signal rather than a refusal. */
export function isOfflineError(message: string | undefined) {
  return looksOffline(message) || /network/i.test(message ?? '');
}
