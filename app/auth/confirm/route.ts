import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { destinationFor } from '@/lib/auth/destination';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const EMAIL_TYPES = new Set<EmailOtpType>(['signup', 'email', 'invite', 'magiclink', 'email_change']);

function redirect(origin: string, path: string) {
  const response = NextResponse.redirect(new URL(path, origin));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

/**
 * Links in sign-up emails land here. Confirms the address, signs the
 * student in and takes them straight to their next step, so nobody has to
 * log in again after confirming.
 *
 * Works with both link styles Supabase can send:
 * - `?token_hash=…&type=signup` (recommended template; opens on any device)
 * - `?code=…` (default template; works in the browser that signed up)
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const code = url.searchParams.get('code');

  // A password-reset link that arrived here: the reset page handles those.
  if (tokenHash && type === 'recovery') {
    return redirect(url.origin, `/auth/reset-password?token_hash=${encodeURIComponent(tokenHash)}&type=recovery`);
  }

  // Supabase couldn't verify the link (expired or already used).
  if (url.searchParams.get('error_code') || url.searchParams.get('error')) {
    return redirect(url.origin, '/auth/login?auth=link_invalid');
  }

  const supabase = await createServerSupabaseClient();
  if (tokenHash && type && EMAIL_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) return redirect(url.origin, '/auth/login?auth=link_invalid');
  } else if (code) {
    // Supabase confirmed the address before sending the student here, so if
    // this browser can't finish signing in (opened on another device), they
    // can still log in normally.
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return redirect(url.origin, '/auth/login?auth=confirmed_login');
  } else {
    return redirect(url.origin, '/auth/login?auth=link_invalid');
  }

  const { data } = await supabase.auth.getUser();
  if (!data.user) return redirect(url.origin, '/auth/login?auth=confirmed_login');

  const destination = await destinationFor(supabase, data.user, 'student');
  if (destination.ok) return redirect(url.origin, destination.path);

  await supabase.auth.signOut();
  return redirect(url.origin, destination.reason === 'driver_only' ? '/driver/login?auth=driver_only' : `/auth/login?auth=${destination.reason}`);
}
