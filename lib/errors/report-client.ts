import { cleanMessage, cleanPath, cleanStack, isNoise, messageOf, sourceOf } from '@/lib/errors/clean';

const sent = new Set<string>();

/**
 * Records a crash seen in the browser in the app error log (Admin › Insights).
 * At most 5 different errors a page load, each once; production only, never
 * during automated tests. A plain fetch, so it works even when the Supabase
 * client failed to load. Failures are ignored.
 */
export function reportClientError(error: unknown) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key || process.env.NODE_ENV !== 'production' || navigator.webdriver) return;
    const raw = messageOf(error);
    const stack = error instanceof Error ? error.stack : undefined;
    if (!raw || isNoise(raw, stack)) return;
    const message = cleanMessage(raw);
    if (sent.has(message) || sent.size >= 5) return;
    sent.add(message);
    const path = cleanPath(location.pathname);
    void fetch(`${url}/rest/v1/rpc/record_app_error`, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_source: sourceOf(path), p_message: message, p_path: path, p_stack: cleanStack(stack) }),
    }).catch(() => undefined);
  } catch {
    // Never let reporting an error cause another one.
  }
}
