'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Payments } from '@/lib/office/payments';
import { problemText } from '@/lib/office/problem';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings } from '@/lib/settings/operations';
import { isMissingSchema } from '@/lib/supabase/missing-schema';
import { everyWhileVisible } from '@/lib/visible-interval';

/** Fees, what waits to be checked and the cash. `missing`: the database doesn't have it yet. */
export function usePayments(supabase: SupabaseClient, ready: boolean) {
  const [data, setData] = useState<(Payments & { graceDays: number }) | null>(null);
  const [state, setState] = useState<'ok' | 'failed' | 'missing'>('ok');
  // An answer to an older question would put back what was just changed.
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const [answer, settings] = await Promise.all([supabase.rpc('office_payments'), fetchOperationsSettings(supabase)]);
    if (mine !== turn.current) return;
    if (answer.error || !(answer.data as Payments | null)?.students) return setState(isMissingSchema(answer.error) ? 'missing' : 'failed');
    setState('ok');
    setData({ ...(answer.data as Payments), graceDays: (settings ?? DEFAULT_OPERATIONS_SETTINGS).fee_grace_days });
  }, [supabase]);

  useEffect(() => {
    if (!ready) return;
    const first = window.setTimeout(() => void reload(), 0);
    const again = everyWhileVisible(() => void reload(), 60_000);
    return () => {
      window.clearTimeout(first);
      again();
    };
  }, [ready, reload]);

  /** Runs one change, then shows what the database now has. */
  const change = useCallback(
    async (name: string, body: Record<string, unknown>): Promise<{ problem: string | null; data: unknown }> => {
      turn.current += 1;
      const { data: given, error } = await supabase.rpc(name, body);
      // Also after a refusal: someone else may have checked it.
      await reload();
      return error ? { problem: problemText(error), data: null } : { problem: null, data: given };
    },
    [reload, supabase],
  );

  return { data, state, reload, change };
}
export type PaymentTools = ReturnType<typeof usePayments>;
