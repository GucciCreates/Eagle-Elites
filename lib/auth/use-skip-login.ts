'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { destinationFor, type Portal } from '@/lib/auth/destination';
import { hasSessionCookie } from '@/lib/supabase/lazy-client';

/** Someone already logged in goes straight to their own page instead of logging in again. */
export function useSkipLogin(supabase: SupabaseClient, portal: Portal) {
  const router = useRouter();
  useEffect(() => {
    if (!hasSessionCookie()) return;
    let here = true;
    void (async () => {
      // Asks the server, not the cookie: a login that ended there must not send them round in a circle.
      const { data: { user } } = await supabase.auth.getUser();
      const destination = user && (await destinationFor(supabase, user, portal));
      if (here && destination && destination.ok) router.replace(destination.path);
    })().catch(() => {});
    return () => { here = false; };
  }, [portal, router, supabase]);
}
