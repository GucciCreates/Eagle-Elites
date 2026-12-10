/**
 * When the internet drops mid-action, Supabase answers with an error like
 * "TypeError: Failed to fetch" (Chrome), "Load failed" (Safari) or
 * "NetworkError…" (Firefox) instead of throwing. These turn that into words.
 */
export const NO_CONNECTION = 'No connection. Check your internet and try again.';

export function looksOffline(message: string | undefined) {
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|fetch failed|networkerror|network request failed|load failed/i.test(message ?? '');
}

/** For a toast: "Could not save: TypeError: Failed to fetch" → "Could not save. No connection…". */
export function plainError(text: string) {
  return looksOffline(text) && !text.includes(NO_CONNECTION) ? `${text.split(':')[0]}. ${NO_CONNECTION}` : text;
}

/** "Couldn't add the holiday: <reason>", or the no-connection line. */
export function failText(what: string, message: string | undefined) {
  return looksOffline(message) ? `${what}. ${NO_CONNECTION}` : `${what}: ${message ?? 'unknown error'}`;
}
