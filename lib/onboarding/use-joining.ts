'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { JoinProfile } from '@/components/onboarding/photos-step';
import { getPostLoginPath } from '@/lib/auth/post-login-path';
import { looksOffline } from '@/lib/offline';
import { createClient } from '@/lib/supabase/client';

/**
 * The signed-in student and their route, for the pages after the sign-up form.
 * Anyone whose application is at another step is sent to that page.
 */
export function useJoining(here: '/onboarding/photos' | '/dashboard') {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [profile, setProfile] = useState<JoinProfile | null>(null);
  const [routeName, setRouteName] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const { data: { session }, error: noSession } = await supabase.auth.getSession();
    // Without internet the login can't be renewed. They are still logged in, so offer to try again.
    if (!session && looksOffline(noSession?.message)) return setFailed(true);
    if (!session) return router.replace('/auth/login');
    const { data, error } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (error || !data) return setFailed(true);
    // Never sent the form (the old default status): that comes first.
    const next = data.status === 'pending' && !data.applied_at ? '/onboarding/profile' : getPostLoginPath(data.status);
    if (next !== here) return router.replace(next);
    // Before approval the route is the one they asked for.
    const routeId = data.route_id ?? data.requested_route_id;
    const route = routeId ? await supabase.from('routes').select('name').eq('id', routeId).maybeSingle() : null;
    setRouteName((route?.data?.name as string | undefined) ?? null);
    setFailed(false);
    setProfile(data as JoinProfile);
  }, [here, router, supabase]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(first);
  }, [load]);

  return { supabase, profile, setProfile, routeName, failed, reload: load };
}
