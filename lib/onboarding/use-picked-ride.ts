'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { formatPkr, monthlyFee } from '@/lib/onboarding/pricing';
import { loadPickedRoute } from '@/lib/onboarding/picked-route';
import { campusLabel, routeEnds } from '@/lib/public/coverage';

/**
 * The route a visitor picked on the landing page, with today's name and fare.
 * Null until it's known, or when they came straight to sign-up.
 */
export function usePickedRide(supabase: SupabaseClient) {
  const [ride, setRide] = useState<{ from: string | null; to: string; fare: string } | null>(null);
  useEffect(() => {
    const picked = loadPickedRoute();
    if (!picked) return;
    let active = true;
    void supabase
      .from('routes')
      .select('id, name, price')
      .eq('id', picked.routeId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        const { from, to } = routeEnds(data.name);
        setRide({
          from: to ? from : null,
          to: campusLabel(data.name),
          fare: `${formatPkr(monthlyFee(data.price, picked.wantsAc))} a month${picked.wantsAc ? ' with AC' : ''}`,
        });
      });
    return () => {
      active = false;
    };
  }, [supabase]);
  return ride;
}
