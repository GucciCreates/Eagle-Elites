'use client';

import { useEffect } from 'react';
import { getPakistanDate } from '@/lib/date/pakistan';

export type VisitStep = 'home' | 'signup';

/** A random id for this browser tab only (sessionStorage, never a cookie). */
function tabVisitId() {
  const key = 'ee-visit-id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
  }
  return id;
}

/**
 * Counts one visit to a step before sign-up, once per tab per day, for
 * Admin › Insights. Sends nothing about the visitor except a random per-tab
 * id. A plain fetch keeps the Supabase client out of the landing page's
 * download; failures are ignored.
 */
export default function VisitBeacon({ step }: { step: VisitStep }) {
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key || navigator.webdriver) return;
    try {
      const sent = `ee-visit-${step}-${getPakistanDate()}`;
      if (sessionStorage.getItem(sent)) return;
      sessionStorage.setItem(sent, '1');
      void fetch(`${url}/rest/v1/rpc/record_site_visit`, {
        method: 'POST',
        keepalive: true,
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_step: step, p_visit_id: tabVisitId() }),
      }).catch(() => undefined);
    } catch {
      // Private browsing without storage: just don't count it.
    }
  }, [step]);
  return null;
}
