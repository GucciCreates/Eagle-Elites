/**
 * One request for the same question asked by several Today cards at once.
 * A result is reused for `ttlMs` (15 s by default), so cards that mount
 * together share it, while each card's own refresh timer still gets fresh
 * numbers. A failed request is never reused.
 */
type Entry = { at: number; promise: Promise<unknown> };

const entries = new Map<string, Entry>();

const failed = (result: unknown) => Boolean(result && typeof result === 'object' && 'error' in result && (result as { error: unknown }).error);

export function sharedRequest<T>(key: string, load: () => PromiseLike<T>, ttlMs = 15_000, now = Date.now()): Promise<T> {
  const hit = entries.get(key);
  if (hit && now - hit.at < ttlMs) return hit.promise as Promise<T>;
  const promise = Promise.resolve(load());
  const entry = { at: now, promise };
  entries.set(key, entry);
  const forget = () => {
    if (entries.get(key) === entry) entries.delete(key);
  };
  promise.then((result) => failed(result) && forget(), forget);
  return promise;
}

/** Forget every shared result (when Today closes, so it opens with fresh numbers). */
export function clearSharedRequests() {
  entries.clear();
}
