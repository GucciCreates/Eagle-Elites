import { App as Phone } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import AuthShell from '@/components/auth/auth-shell';
import { WEBSITE } from './paths';

/** How long an app left open goes before it asks again. Short trips, to the camera or a store, don't count. */
const ASK_AGAIN = 12 * 3600_000;
const STORES = /^https:\/\/(play\.google\.com|apps\.apple\.com)\//;

/**
 * The website says which versions still work (public/app-version.json; docs/phone-apps.md, "Asking students to
 * update"). Null means carry on. Only a clear "too old" stops anyone: not a bad connection, and not a mistake in the file.
 */
async function tooOld(): Promise<{ store: string } | null> {
  try {
    const build = Number((await Phone.getInfo()).build);
    if (!build) return null;
    const answer = await fetch(`${WEBSITE}/app-version.json`, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!answer.ok) return null;
    const { oldest, store } = (await answer.json())[Capacitor.getPlatform()];
    if (!Number.isInteger(oldest) || build >= oldest) return null;
    return { store: STORES.test(store) ? store : '' };
  } catch {
    return null;
  }
}

export function useTooOld() {
  const [old, setOld] = useState<{ store: string } | null>(null);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let asked = 0;
    const ask = () => {
      if (Date.now() - asked < ASK_AGAIN) return;
      asked = Date.now();
      void tooOld().then(setOld);
    };
    ask();
    const listening = Phone.addListener('resume', ask);
    return () => void listening.then((listener) => listener.remove());
  }, []);
  return old;
}

export default function UpdateApp({ store }: { store: string }) {
  const name = Capacitor.getPlatform() === 'ios' ? 'App Store' : 'Play Store';
  return (
    <AuthShell panel="login" title="Please update the app" subtitle="This version no longer works. Your rides and fees are safe, and you stay logged in.">
      {store
        ? <a href={store} target="_blank" rel="noreferrer" className="ee-btn ee-btn-primary w-full">Open the {name}</a>
        : <p className="text-base leading-6">Open the {name}, search for <b>Eagles Elite</b> and tap Update.</p>}
    </AuthShell>
  );
}
