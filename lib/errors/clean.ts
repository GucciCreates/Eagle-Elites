/**
 * Prepares an error for the app error log (public.app_errors): short, and with
 * anything that could identify a person masked, so the log is safe to keep.
 */
export type ErrorSource = 'rider' | 'driver' | 'admin' | 'site' | 'server';

/** Which app a page belongs to. */
export function sourceOf(path: string): Exclude<ErrorSource, 'server'> {
  if (path.startsWith('/dashboard')) return 'rider';
  if (path.startsWith('/driver')) return 'driver';
  if (path.startsWith('/admin')) return 'admin';
  return 'site';
}

/** Masks emails, ids, tokens and long numbers (phones, CNICs, amounts) and trims to 300 characters. */
export function cleanMessage(message: string) {
  return message
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>')
    .replace(/\+?\d[\d -]{3,}\d/g, '<number>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/** A page address without its query or hash (they can carry codes and names). */
export function cleanPath(path: string) {
  return path.split(/[?#]/)[0].slice(0, 200);
}

/** The first few lines of a stack trace, without query strings. */
export function cleanStack(stack: string | undefined) {
  if (!stack) return null;
  return stack
    .split('\n')
    .slice(0, 8)
    .map((line) => cleanMessage(line.replace(/\?[^):\s]*/g, '')))
    .join('\n')
    .slice(0, 1500);
}

/**
 * Noise that isn't a bug in the app: lost connections, browser extensions,
 * cross-origin scripts the browser hides, and a harmless resize warning.
 */
export function isNoise(message: string, stack?: string | null) {
  if (/failed to fetch|fetch failed|networkerror|network request failed|load failed|the internet connection appears to be offline/i.test(message)) return true;
  if (/^script error\.?$/i.test(message.trim())) return true;
  if (/resizeobserver loop/i.test(message)) return true;
  if (/abort(ed)?error|the (operation|user) (was )?abort/i.test(message)) return true;
  if (stack && /(chrome|moz|safari)-extension:\/\//.test(stack)) return true;
  return false;
}

/** The message of anything thrown. */
export function messageOf(error: unknown) {
  if (error instanceof Error) return `${error.name === 'Error' ? '' : `${error.name}: `}${error.message}`;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}
