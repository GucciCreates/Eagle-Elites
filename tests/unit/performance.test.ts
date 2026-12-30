import { describe, expect, it } from 'vitest';
import { hasSessionCookie } from '@/lib/supabase/lazy-client';

describe('hasSessionCookie', () => {
  it('finds a Supabase session cookie, plain or chunked', () => {
    expect(hasSessionCookie('sb-abcd-auth-token=base64-xyz')).toBe(true);
    expect(hasSessionCookie('theme=dark; sb-abcd-auth-token.0=base64-x; sb-abcd-auth-token.1=y')).toBe(true);
  });

  it('ignores other cookies, so signed-out visitors skip the SDK download', () => {
    expect(hasSessionCookie('')).toBe(false);
    expect(hasSessionCookie('theme=dark; _ga=GA1.1')).toBe(false);
    expect(hasSessionCookie('sb-abcd-auth-token-code-verifier=abc')).toBe(false);
    expect(hasSessionCookie('xsb-abcd-auth-token=1')).toBe(false);
  });
});
