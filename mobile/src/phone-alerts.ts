import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { PushNotifications } from '@capacitor/push-notifications';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AlertState } from '@/lib/student/phone-alerts';
import { openPage } from './next';

// In place of lib/student/phone-alerts.ts.
export const ALERTS_CHANGED = 'ee:alerts';

// Without the Firebase file (vite.config.ts looks for it) registering would crash the app.
// iPhones need Apple's key first: docs/phone-apps.md, step 3.
const available = process.env.ALERTS === 'on' && Capacitor.getPlatform() !== 'ios' && Capacitor.isPluginAvailable('PushNotifications');
const ASKED = 'alerts-asked';

const allowed = async () => (await PushNotifications.checkPermissions()).receive;

export async function alertState(): Promise<AlertState> {
  if (!available) return 'none';
  const answer = await allowed();
  if (answer === 'granted') return 'none';
  if (answer === 'denied') return 'blocked';
  return (await Preferences.get({ key: ASKED })).value ? 'off' : 'ask';
}

export async function notNow() {
  await Preferences.set({ key: ASKED, value: 'yes' });
  window.dispatchEvent(new Event(ALERTS_CHANGED));
}

export async function turnOnAlerts() {
  const { receive } = await PushNotifications.requestPermissions();
  if (receive === 'granted') await PushNotifications.register();
  await notNow();
}

/** Once, when the app starts. */
export function listenForAlerts(supabase: SupabaseClient) {
  if (!available) return;
  // The name shows in the phone's settings. lib/push/app-phones.ts sends to this id.
  void PushNotifications.createChannel({ id: 'updates', name: 'Fees and rides', importance: 4 });
  // Google's address for this phone. It can change, so it is saved again each time the app opens.
  void PushNotifications.addListener('registration', ({ value }) => void supabase.rpc('save_app_phone', { p_token: value }).then());
  void PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => openPage(notification.data?.url));
  supabase.auth.onAuthStateChange((event, session) => {
    if (event !== 'INITIAL_SESSION' && event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return;
    void allowed().then((answer) => {
      if (answer !== 'granted') return;
      // Logged out: Google forgets this phone, and the server drops it at the next alert.
      void (session ? PushNotifications.register() : PushNotifications.unregister());
    });
  });
}
