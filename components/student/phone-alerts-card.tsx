'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { pushState, turnOffPush, turnOnPush, type PushState } from '@/lib/push/client';
import { CardHead, Notice, Switch } from '@/components/student/ui';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

const HINT: Partial<Record<PushState, string>> = {
  'needs-install': 'On iPhone, alerts work once Eagle Elites is on your home screen: tap Share, then “Add to Home Screen”, then open it from there.',
  unsupported: 'This browser can’t show alerts. Try Chrome on Android, or add the app to your iPhone home screen.',
  blocked: 'Alerts are blocked for this site. Allow notifications for Eagle Elites in your phone or browser settings, then come back.',
};

/**
 * Trip alerts on this phone: "your ride is on the way", "you are next",
 * "your ride is here" and delays, as phone notifications. Free, separate from
 * WhatsApp updates, and set per phone.
 */
export default function PhoneAlertsCard({ supabase, studentId, demo, say }: { supabase: SupabaseClient; studentId: string; demo: boolean; say: Say }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (demo) return;
    let live = true;
    void pushState()
      .then((value) => live && setState(value))
      .catch(() => live && setState('unsupported'));
    return () => {
      live = false;
    };
  }, [demo]);

  // Nothing to offer until the office has set up push.
  if (!demo && (state === null || state === 'not-set-up')) return null;

  const shown: PushState = demo ? 'off' : state!;
  const toggle = async (on: boolean) => {
    if (demo) {
      say('ok', on ? 'Trip alerts on (demo).' : 'Trip alerts off (demo).');
      return;
    }
    setBusy(true);
    const result = on ? await turnOnPush(supabase, studentId) : await turnOffPush(supabase);
    setBusy(false);
    if (result === 'error') {
      say('error', 'Couldn’t change trip alerts. Try again.');
      return;
    }
    setState(result);
    if (result === 'on') say('ok', 'Trip alerts are on for this phone.');
    else if (result === 'off' && !on) say('ok', 'Trip alerts are off for this phone.');
  };

  return (
    <section aria-labelledby="alerts-title" className="st-card st-rise-2 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <CardHead id="alerts-title" title="Trip alerts on this phone" hint="On the way, you’re next, your ride is here, and delays. Free." />
        {(shown === 'on' || shown === 'off') && (
          <Switch checked={shown === 'on'} disabled={busy} label="Trip alerts on this phone" onChange={(value) => void toggle(value)} />
        )}
      </div>
      {HINT[shown] && <Notice tone="info">{HINT[shown]}</Notice>}
    </section>
  );
}
