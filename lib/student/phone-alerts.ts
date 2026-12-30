/**
 * Alerts on this phone. ask: not asked yet. off: said "Not now", or no.
 * blocked: the phone won't ask again. none: nothing to ask, alerts are on or can't be.
 */
export type AlertState = 'ask' | 'off' | 'blocked' | 'none';

/** On `window`, after an answer. */
export const ALERTS_CHANGED = 'ee:alerts';

// The website has no alerts. The phone app does (mobile/src/phone-alerts.ts).
export const alertState = async (): Promise<AlertState> => 'none';
export const turnOnAlerts = async () => {};
export const notNow = async () => {};
