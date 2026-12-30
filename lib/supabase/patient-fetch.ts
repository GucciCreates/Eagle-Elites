/** A weak signal can swallow a request without ever failing it. Longer than any normal answer takes. */
export const ANSWER_MS = 25_000;
/** A photo on a very slow connection takes minutes. */
export const UPLOAD_MS = 180_000;

/**
 * fetch that gives up, in the words a browser uses when there is no internet, so every page's
 * "No connection. Try again." covers it (lib/offline.ts). Named AbortError because Supabase's
 * client asks again up to three times after other failures, and the student would wait for each.
 */
export const patientFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const uploading = url.includes('/storage/v1/object/') && !url.includes('/object/sign/');
  const stop = new AbortController();
  const caller = init?.signal;
  if (caller?.aborted) stop.abort(caller.reason);
  else caller?.addEventListener('abort', () => stop.abort(caller.reason), { once: true });
  const gaveUp = new DOMException('Failed to fetch: no answer in time', 'AbortError');
  // Left running after the answer starts: the rest of it can get stuck too. Too late, it does nothing.
  setTimeout(() => stop.abort(gaveUp), uploading ? UPLOAD_MS : ANSWER_MS);
  return fetch(input, { ...init, signal: stop.signal }).catch((error: unknown) => {
    // Older phones report every stop in their own words.
    throw stop.signal.aborted && !caller?.aborted ? gaveUp : error;
  });
};
