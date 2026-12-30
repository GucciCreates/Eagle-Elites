'use client';

import { useEffect, useState } from 'react';
import { ALERTS_CHANGED, alertState, notNow, turnOnAlerts, type AlertState } from '@/lib/student/phone-alerts';

/** Whether to offer alerts on this phone. Always 'none' on the website. */
export function useAlertState() {
  const [state, setState] = useState<AlertState>('none');
  useEffect(() => {
    const read = () => void alertState().then(setState, () => {});
    read();
    window.addEventListener(ALERTS_CHANGED, read);
    // They may have changed it in the phone's settings.
    document.addEventListener('visibilitychange', read);
    return () => {
      window.removeEventListener(ALERTS_CHANGED, read);
      document.removeEventListener('visibilitychange', read);
    };
  }, []);
  return state;
}

/** Asked once, before the phone's own question. After that it is in the account menu. */
export default function AlertsCard() {
  const state = useAlertState();
  if (state !== 'ask') return null;
  return (
    <section className="sd-card" aria-labelledby="alerts-title">
      <h2 id="alerts-title" className="!text-[17px] font-bold">Get alerts on this phone?</h2>
      <p className="mt-1 text-[15px] leading-6 text-[var(--st-muted)]">When the office answers you, your fee is due, or your ride times change.</p>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" className="ee-btn ee-btn-ink" onClick={() => void turnOnAlerts()}>Turn on</button>
        <button type="button" className="ee-btn ee-btn-secondary" onClick={() => void notNow()}>Not now</button>
      </div>
    </section>
  );
}
