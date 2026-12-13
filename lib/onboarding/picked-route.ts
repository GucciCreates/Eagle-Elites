/**
 * The route a visitor chose on the landing page, carried through sign-up
 * (including the Google round trip) so onboarding can start with it picked.
 * Browser-only and best effort: storage can be blocked or empty.
 */
const KEY = 'ee-picked-route';
const MAX_AGE_MS = 7 * 24 * 3_600_000;

/** `stop` is the office's name for the pickup stop, when they chose one on the corridor map. */
export type PickedRoute = { routeId: string; wantsAc: boolean; stop?: string };

export function savePickedRoute(routeId: string, wantsAc = false, stop?: string) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ routeId, wantsAc, stop, at: Date.now() }));
  } catch {
    // Storage blocked: onboarding just starts with no route picked.
  }
}

export function loadPickedRoute(): PickedRoute | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { routeId?: unknown; wantsAc?: unknown; stop?: unknown; at?: unknown };
    if (typeof value.routeId !== 'string' || typeof value.at !== 'number' || Date.now() - value.at > MAX_AGE_MS) return null;
    return { routeId: value.routeId, wantsAc: value.wantsAc === true, ...(typeof value.stop === 'string' && { stop: value.stop }) };
  } catch {
    return null;
  }
}

export function clearPickedRoute() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/** "+923001234567", "923001234567" or "03001234567" -> "03001234567" for the phone field. */
export function phoneForField(stored: string | null | undefined) {
  if (!stored) return '';
  const digits = stored.replace(/\D/g, '');
  if (digits.startsWith('92') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('0')) return digits;
  if (digits.length === 10) return `0${digits}`;
  return stored;
}
