'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { pushState, turnOffPush, turnOnPush, type PushState } from '@/lib/push/client';
import { Notice, Switch } from '@/components/student/ui';
import Icon from '@/components/ui/icons';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

const HINT: Partial<Record<PushState, string>> = {
  'needs-install': 'On iPhone, alerts work once Eagles Elite is on your home screen: tap Share, then “Add to Home Screen”, then open it from there.',
  unsupported: 'This browser can’t show alerts. Try Chrome on Android, or add the app to your iPhone home screen.',
  blocked: 'Alerts are blocked for this site. Allow notifications for Eagles Elite in your phone or browser settings, then come back.',
};

/**
 * Me › Smart trip alerts, on this phone: "your ride is on the way", "you are next",
 * "your ride is here" and delays, as phone notifications. Free, separate from
 * WhatsApp updates, and set per phone.
 */
export default function PhoneAlertsRow({ supabase, studentId, demo, say }: { supabase: SupabaseClient; studentId: string; demo: boolean; say: Say }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoOn, setDemoOn] = useState(true);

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

  const shown: PushState = demo ? (demoOn ? 'on' : 'off') : state!;
  const toggle = async (on: boolean) => {
    if (demo) {
      setDemoOn(on);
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
    <div className="py-4">
      <div className="flex items-center gap-3.5">
        <Icon name="bell" size={26} className="shrink-0 text-[var(--st-gold)]" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15.5px] font-semibold">Phone alerts</h3>
          <p className="mt-0.5 text-[13.5px] leading-5 text-[var(--st-muted)]">Van on the way, van is here, delays and next week’s rides.</p>
        </div>
        {(shown === 'on' || shown === 'off') && <Switch checked={shown === 'on'} disabled={busy} label="Phone alerts" onChange={(value) => void toggle(value)} />}
      </div>
      {HINT[shown] && (
        <div className="mt-3">
          <Notice tone="info">{HINT[shown]}</Notice>
        </div>
      )}
    </div>
  );
}

/**
 * Right after booking: asks once to turn on alerts on this phone. Nothing is
 * shown when they are on already, or can't work here.
 */
export function PhoneAlertsAsk({ supabase, studentId, demo, say }: { supabase: SupabaseClient; studentId: string; demo: boolean; say: Say }) {
  const [state, setState] = useState<PushState | null>(demo ? 'off' : null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (demo) return;
    let live = true;
    void pushState()
      .then((value) => live && setState(value))
      .catch(() => live && setState(null));
    return () => {
      live = false;
    };
  }, [demo]);
  if (state !== 'off' && state !== 'needs-install') return null;
  return (
    <div className="mt-4 rounded-2xl border border-yellow-300/25 bg-[var(--st-gold-soft)] p-4">
      <p className="text-[15px] font-semibold">Get told when your van is coming</p>
      {state === 'needs-install' ? (
        <p className="mt-1 text-[14px] leading-5 text-zinc-300">On iPhone, put Eagles Elite on your home screen first: tap Share, then “Add to Home Screen”, and open it from there.</p>
      ) : (
        <>
          <p className="mt-1 text-[14px] leading-5 text-zinc-300">Van updates, and a reminder each weekend about next week’s rides.</p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const result = demo ? 'on' : await turnOnPush(supabase, studentId);
              setBusy(false);
              if (result === 'error') return say('error', 'Couldn’t turn on alerts. Try again in Me.');
              setState(result);
              if (result === 'on') say('ok', demo ? 'Alerts on (demo).' : 'Alerts are on for this phone.');
            }}
            className="st-press mt-3 min-h-11 rounded-xl border border-[var(--st-gold)] px-4 text-[15px] font-semibold text-[var(--st-gold-text)] disabled:opacity-50"
          >
            {busy ? 'One moment…' : 'Turn on alerts'}
          </button>
        </>
      )}
    </div>
  );
}
