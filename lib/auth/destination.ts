import type { SupabaseClient, User } from '@supabase/supabase-js';
import { getPostLoginPath } from '@/lib/auth/post-login-path';

export type Portal = 'student' | 'admin' | 'driver';

/** Why a signed-in user can't continue in the portal they used. */
export type DestinationFailure = 'admin_only' | 'driver_only' | 'setup_failed' | 'not_student';

export type Destination = { ok: true; path: string } | { ok: false; reason: DestinationFailure };

/** The name to start a new student profile with: what they typed, or what Google sent. */
export function nameFromUser(user: Pick<User, 'email' | 'user_metadata'>) {
  return String(
    user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Eagle Elites student',
  ).trim();
}

/**
 * Where a freshly signed-in user should go. Shared by password log-in,
 * Google sign-in and email confirmation links, so all three behave the same.
 *
 * Students without a profile get one here. Sign-up can't create it when
 * email confirmation is on, because there is no session until the link is
 * opened, so the first sign-in after confirming creates it instead.
 */
export async function destinationFor(supabase: SupabaseClient, user: User, portal: Portal): Promise<Destination> {
  if (portal === 'admin') {
    const { data, error } = await supabase.from('admin_users').select('id').eq('id', user.id).maybeSingle();
    return !error && data ? { ok: true, path: '/admin/dashboard' } : { ok: false, reason: 'admin_only' };
  }

  if (portal === 'driver') {
    const { data, error } = await supabase.from('drivers').select('id').eq('id', user.id).eq('active', true).maybeSingle();
    return !error && data ? { ok: true, path: '/driver/dashboard' } : { ok: false, reason: 'driver_only' };
  }

  const { data: admin, error: adminError } = await supabase.from('admin_users').select('id').eq('id', user.id).maybeSingle();
  if (adminError) return { ok: false, reason: 'setup_failed' };
  if (admin) return { ok: true, path: '/admin/dashboard' };

  const { data: driver, error: driverError } = await supabase
    .from('drivers')
    .select('id')
    .eq('id', user.id)
    .eq('active', true)
    .maybeSingle();
  if (driverError) return { ok: false, reason: 'setup_failed' };
  if (driver) return { ok: true, path: '/driver/dashboard' };

  if (user.user_metadata?.account_type === 'driver') return { ok: false, reason: 'driver_only' };

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, role, status, full_name')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) return { ok: false, reason: 'setup_failed' };

  const fullName = nameFromUser(user);

  if (!profile) {
    // Role and status are forced to student / incomplete by the database.
    const { error } = await supabase.from('profiles').insert({
      id: user.id,
      email: user.email ?? '',
      full_name: fullName,
      role: 'student',
      status: 'incomplete',
    });
    return error ? { ok: false, reason: 'setup_failed' } : { ok: true, path: '/onboarding/profile' };
  }

  if (profile.role !== 'student') return { ok: false, reason: 'not_student' };

  if (!profile.full_name && fullName) {
    await supabase.from('profiles').update({ full_name: fullName }).eq('id', user.id);
  }

  return { ok: true, path: getPostLoginPath(profile.status) };
}

