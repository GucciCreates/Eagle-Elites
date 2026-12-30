// Keep in step with Supabase: Authentication → Policies → Minimum password length.
export const PASSWORD_MIN_LENGTH = 8;

const EASY_PASSWORD = 'That password is too easy to guess. Please choose a different one.';

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function validateEmail(value: string): string | undefined {
  const email = normalizeEmail(value);
  if (!email) return 'Enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Enter a valid email address, like name@example.com.';
  }
  return undefined;
}

// Spelling slips that would leave a student with an address that isn't theirs. Our own students' email providers only.
const PROVIDERS = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com'];
/** Real ones that only look like a slip. */
const ALSO_REAL = ['mail.com', 'ymail.com', 'email.com', 'fmail.com'];

/** One wrong, missing, extra or swapped letter apart. */
function oneSlip(a: string, b: string) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  const [x, y] = [a.slice(start), b.slice(start)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** "ali@gmial.com" → "ali@gmail.com". Only a suggestion: the student decides. */
export function suggestEmail(value: string): string | null {
  const [name, domain, ...rest] = normalizeEmail(value).split('@');
  if (!name || !domain || rest.length || [...PROVIDERS, ...ALSO_REAL].includes(domain)) return null;
  const meant = PROVIDERS.find((provider) => oneSlip(domain, provider) || domain === provider.replace('.com', ''));
  return meant ? `${name}@${meant}` : null;
}

/** The first passwords anyone would try: one letter over and over, a run like 12345678, and the usual words. */
function easyToGuess(value: string) {
  const text = value.toLowerCase();
  const runs = ['01234567890123456789', '98765432109876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'];
  return /^(.{1,2})\1+$/.test(text) || runs.some((run) => run.includes(text)) || /^(password|pakistan|eagles?elite|qwerty|iloveyou|admin|student|abc)[\d@!#.]*$/.test(text);
}

export function validateNewPassword(value: string): string | undefined {
  if (!value) return 'Enter a password.';
  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (easyToGuess(value)) return EASY_PASSWORD;
  return undefined;
}

/** 0 (empty) to 4. Under the minimum length it never gets past 1, whatever is in it. */
export function passwordStrength(value: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!value) return { score: 0, label: '' };
  if (value.length < PASSWORD_MIN_LENGTH) return { score: 1, label: 'Too short' };
  if (easyToGuess(value)) return { score: 1, label: 'Too easy to guess' };
  const extras = [
    /[a-z]/.test(value) && /[A-Z]/.test(value),
    /\d/.test(value) || /[^A-Za-z0-9]/.test(value),
    value.length >= 12,
  ].filter(Boolean).length;
  return [
    { score: 1 as const, label: 'Weak' },
    { score: 2 as const, label: 'Fair' },
    { score: 3 as const, label: 'Good' },
    { score: 4 as const, label: 'Strong' },
  ][extras];
}

export function validateConfirmPassword(
  password: string,
  confirm: string,
): string | undefined {
  if (!confirm) return 'Confirm your password.';
  if (password !== confirm) return 'Passwords do not match.';
  return undefined;
}

/** Turns Supabase/network errors into short, friendly messages. */
export function friendlyAuthError(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err && 'message' in err
        ? String((err as { message: unknown }).message)
        : '';
  const message = raw.toLowerCase();

  if (!message) return fallback;
  if (message.includes('invalid login credentials')) {
    return 'That email and password don’t match. Please try again.';
  }
  if (message.includes('email not confirmed')) {
    return 'Please confirm your email first. Check your inbox for the link.';
  }
  if (
    message.includes('already registered') ||
    message.includes('already been registered') ||
    message.includes('user already exists')
  ) {
    return 'An account with this email already exists. Try logging in instead.';
  }
  const seconds = message.match(/only request this after (\d+) second/)?.[1];
  if (seconds) return `Please wait ${seconds} seconds, then try again.`;
  if (message.includes('user is banned')) return 'This account is switched off. Please message us on WhatsApp.';
  if (message.includes('email address') && message.includes('invalid')) return 'That email address can’t be used. Please check the spelling.';
  if (message.includes('database error')) return fallback;
  if (message.includes('rate limit') || message.includes('too many')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (message.includes('should be different')) {
    return 'Your new password must be different from your old one.';
  }
  if (message.includes('password should be at least')) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (message.includes('weak') || message.includes('pwned')) {
    return EASY_PASSWORD;
  }
  if (
    message.includes('auth session missing') ||
    message.includes('expired') ||
    (message.includes('invalid') && message.includes('token'))
  ) {
    return 'This link is invalid or has expired. Please request a new one.';
  }
  if (message.includes('failed to fetch') || message.includes('network')) {
    return 'Can’t reach the server. Check your connection and try again.';
  }
  if (message.includes('provider is not enabled') || message.includes('unsupported provider')) {
    return 'Google sign-in isn’t switched on yet. Please use your email and password for now.';
  }
  if (message.includes('error sending') || message.includes('sending confirmation') || message.includes('sending recovery')) {
    return 'We couldn’t send the email just now. Please try again in a few minutes, or message us on WhatsApp.';
  }
  if (message.includes('signups not allowed')) {
    return 'Sign-ups are currently closed. Please contact us on WhatsApp.';
  }
  return raw || fallback;
}

/**
 * Messages for `?auth=…` codes that sign-in links and Google send people
 * back with. Each login page shows the matching one.
 */
export const AUTH_NOTICES: Record<string, { tone: 'error' | 'info' | 'success'; text: string }> = {
  google_failed: { tone: 'error', text: 'Google sign-in didn’t finish. Please try again, or use your email and password.' },
  google_cancelled: { tone: 'info', text: 'Google sign-in was cancelled. You can try again, or use your email and password.' },
  google_unavailable: { tone: 'error', text: 'Google sign-in isn’t switched on yet. Please use your email and password for now.' },
  setup_failed: { tone: 'error', text: 'You signed in, but we couldn’t finish setting up your account. Please try again.' },
  not_student: { tone: 'error', text: 'This account isn’t a student account. Try the admin or driver sign-in, or contact us.' },
  admin_only: { tone: 'error', text: 'This account isn’t registered for the admin portal. Use an authorised admin account.' },
  driver_only: { tone: 'error', text: 'This account isn’t linked to an active driver. Ask an administrator to invite you.' },
  link_invalid: { tone: 'error', text: 'That email link has expired or was already used. Log in, or ask for a new link.' },
  confirmed_login: { tone: 'success', text: 'Your email is confirmed. Log in to continue.' },
  account_deleted: { tone: 'success', text: 'Your account is deleted.' },
};

/** Reads and clears `?auth=…` (or an error Supabase put in the URL hash). */
export function takeAuthNotice() {
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  let code = params.get('auth');
  if (!code && (hash.get('error_code') || hash.get('error'))) code = 'link_invalid';
  if (!code) return null;
  window.history.replaceState(null, '', window.location.pathname);
  return AUTH_NOTICES[code] ?? null;
}
