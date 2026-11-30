import { NextResponse } from 'next/server';
import { destinationFor, type DestinationFailure, type Portal } from '@/lib/auth/destination';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const LOGIN: Record<Portal, string> = {
  student: '/auth/login',
  admin: '/admin/login',
  driver: '/driver/login',
};

function redirect(origin: string, path: string) {
  const response = NextResponse.redirect(new URL(path, origin));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

/** Why Google sent the user back without a code, in our own words. */
function providerReason(description: string | null) {
  const text = (description ?? '').toLowerCase();
  if (text.includes('not enabled') || text.includes('unsupported provider')) return 'google_unavailable';
  if (text.includes('access_denied') || text.includes('denied') || text.includes('cancel')) return 'google_cancelled';
  return 'google_failed';
}

/**
 * Google sign-in lands here. Exchanges the one-time code for a session and
 * sends the user on: admins and drivers to their dashboards, new students
 * to onboarding, returning students to their current step.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = url.searchParams.get('portal');
  const portal: Portal = requested === 'admin' || requested === 'driver' ? requested : 'student';
  const code = url.searchParams.get('code');

  if (!code) {
    const reason = providerReason(url.searchParams.get('error_description') ?? url.searchParams.get('error'));
    return redirect(url.origin, `${LOGIN[portal]}?auth=${reason}`);
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return redirect(url.origin, `${LOGIN[portal]}?auth=google_failed`);

  const destination = await destinationFor(supabase, data.user, portal);
  if (destination.ok) return redirect(url.origin, destination.path);

  await supabase.auth.signOut();
  const where: Record<DestinationFailure, string> = {
    admin_only: '/admin/login?auth=admin_only',
    driver_only: '/driver/login?auth=driver_only',
    setup_failed: `${LOGIN[portal]}?auth=setup_failed`,
    not_student: '/auth/login?auth=not_student',
  };
  return redirect(url.origin, where[destination.reason]);
}
