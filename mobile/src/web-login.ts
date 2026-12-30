import { App as Phone } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Preferences } from '@capacitor/preferences';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { destinationFor } from '@/lib/auth/destination';
import { AUTH_NOTICES, friendlyAuthError } from '@/lib/auth/form';
import { router } from './next';

// Logging in with Google or Apple. Their page opens in the phone's browser, because Google refuses to run inside an
// app. It comes back to the app's own address, com.eagleselitepk.app://login, with a one-time code. The code is
// worth nothing without the secret this app kept when it started (PKCE), so another app can't use it.

export type Provider = 'google' | 'apple';
type State = { busy: Provider | null; error: string };
const FAILED = 'Login didn’t finish. Please try again, or use your email and password.';

// Kept here and not on the page: Android may close the app while the browser is in front.
const IDLE: State = { busy: null, error: '' };
let state = IDLE;
/** The last address that came back. The phone can report the same one twice. */
let back = '';
const listeners = new Set<() => void>();
function show(next: State) {
  state = next;
  listeners.forEach((listener) => listener());
}
export const useWebLogin = () => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
}, () => state);

/** Leaving the page takes an old error with it. */
export const forgetError = () => { if (state.error) show(IDLE); };

export async function startWebLogin(supabase: SupabaseClient, provider: Provider) {
  back = '';
  show({ busy: provider, error: '' });
  try {
    if (!navigator.onLine) throw new TypeError('Failed to fetch');
    // The test app has its own id, so it doesn't open the real one.
    const { id } = await Phone.getInfo();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${id}://login`, skipBrowserRedirect: true, ...(provider === 'google' && { queryParams: { prompt: 'select_account' } }) },
    });
    if (error) throw error;
    await Browser.open({ url: data.url });
  } catch (reason) {
    show({ busy: null, error: friendlyAuthError(reason, FAILED) });
  }
}

async function finish(supabase: SupabaseClient, address: string) {
  const url = new URL(address);
  if (url.host !== 'login' || back === address) return;
  back = address;
  // Closes it on an iPhone. Android has already done so.
  void Browser.close().catch(() => {});
  // Not one we asked for: a link in some other app, or an old one that Android opens again.
  const { keys } = await Preferences.keys();
  if (!keys.some((key) => key.endsWith('-code-verifier')) || (await supabase.auth.getSession()).data.session) return show(IDLE);
  const code = url.searchParams.get('code');
  if (!code) return show({ busy: null, error: url.searchParams.get('error') === 'access_denied' ? '' : FAILED });

  show({ busy: state.busy ?? 'google', error: '' });
  let signedIn = false;
  try {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    signedIn = true;
    const destination = await destinationFor(supabase, data.user, 'student');
    if (!destination.ok) throw new Error(AUTH_NOTICES[destination.reason].text);
    show(IDLE);
    router.replace(destination.path);
  } catch (reason) {
    if (signedIn) await supabase.auth.signOut({ scope: 'local' });
    show({ busy: null, error: signedIn || !navigator.onLine ? friendlyAuthError(reason, FAILED) : FAILED });
  }
}

/** Once, when the app starts. */
export function listenForWebLogin(supabase: SupabaseClient) {
  void Phone.addListener('appUrlOpen', ({ url }) => void finish(supabase, url));
  // Android closed the app while the browser was in front.
  void Phone.getLaunchUrl().then((launch) => { if (launch?.url) void finish(supabase, launch.url); });
  // They closed the browser themselves. When it closes because they are done, the address arrives around the same moment.
  void Browser.addListener('browserFinished', () => {
    setTimeout(() => { if (!back && state.busy) show(IDLE); }, 1500);
  });
}
