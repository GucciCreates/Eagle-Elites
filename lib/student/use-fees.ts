'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { looksOffline, NO_CONNECTION } from '@/lib/offline';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings } from '@/lib/settings/operations';
import { fetchPaymentSettings, type PaymentSettings } from '@/lib/settings/payment';
import { joinedOn, type FeeFields } from '@/lib/fees';
import { monthlyFee } from '@/lib/onboarding/pricing';
import type { FeePaid, FeeReceipt } from '@/lib/student/fee-view';
import { compressImage, uploadPath } from '@/lib/upload/compress';
import { everyWhileVisible } from '@/lib/visible-interval';

export type FeeData = { bank: PaymentSettings; /** Null when the office hasn't set it. */ monthly: number | null; student: FeeFields; joined: string | null; graceDays: number; receipts: FeeReceipt[]; payments: FeePaid[] };
export type Payment = { month: string; amount: number; paidOn: string } & ({ method: 'online'; file: File } | { method: 'cash'; paidTo: string });

const COLUMNS = 'id, fee_month, amount_pkr, method, paid_to, paid_on, status, review_note, created_at';

/** The student's fee, what they sent and what the office recorded. Loaded once the login is checked (`ready`). */
export function useFees(supabase: SupabaseClient, studentId: string, routeId: string | null, ready: boolean) {
  const [data, setData] = useState<FeeData | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const [me, bank, operations, route, receipts, payments] = await Promise.all([
      // Read again each time: the office may have accepted a payment since.
      supabase.from('profiles').select('*').eq('id', studentId).maybeSingle(),
      fetchPaymentSettings(supabase),
      fetchOperationsSettings(supabase),
      routeId ? supabase.from('routes').select('price').eq('id', routeId).maybeSingle() : null,
      supabase.from('fee_receipts').select(COLUMNS).eq('student_id', studentId).order('created_at', { ascending: false }),
      supabase.from('fee_payments').select('fee_month, amount, paid_on').eq('student_id', studentId).order('fee_month', { ascending: false }),
    ]);
    if (me.error || !me.data || route?.error || receipts.error || payments.error) return setFailed(true);
    setFailed(false);
    setData({
      bank,
      // The office may have given them their own fee.
      monthly: me.data.own_fee ?? (Number(route?.data?.price) > 0 ? monthlyFee(Number(route?.data?.price), Boolean(me.data.wants_ac)) : null),
      student: me.data as FeeFields,
      joined: joinedOn(me.data),
      graceDays: (operations ?? DEFAULT_OPERATIONS_SETTINGS).fee_grace_days,
      receipts: receipts.data as FeeReceipt[],
      payments: payments.data as FeePaid[],
    });
  }, [routeId, studentId, supabase]);

  useEffect(() => {
    if (!ready) return;
    const first = window.setTimeout(() => void reload(), 0);
    const again = everyWhileVisible(() => void reload(), 120_000);
    return () => {
      window.clearTimeout(first);
      again();
    };
  }, [ready, reload]);

  /** Sends a receipt picture, or who got the cash. Gives back what went wrong, or null. */
  const send = useCallback(
    async (payment: Payment) => {
      let proof: string | null = null;
      if (payment.method === 'online') {
        const file = await compressImage(payment.file);
        proof = uploadPath(studentId, `fee-${payment.month.slice(0, 7)}`, file);
        const { error } = await supabase.storage.from('fee-receipts').upload(proof, file, { contentType: file.type });
        if (error) return looksOffline(error.message) ? NO_CONNECTION : /size|large/i.test(error.message) ? 'That file is too large. Send a screenshot or a smaller photo.' : 'The receipt did not upload. Please try again.';
      }
      const { error } = await supabase.from('fee_receipts').insert({
        student_id: studentId,
        fee_month: payment.month,
        amount_pkr: payment.amount,
        method: payment.method,
        paid_to: payment.method === 'cash' ? payment.paidTo : null,
        paid_on: payment.paidOn,
        proof_path: proof,
      });
      await reload();
      if (!error) return null;
      if (looksOffline(error.message)) return NO_CONNECTION;
      return error.code === '23505' ? 'You already sent this month. The office is checking it.' : 'Could not send it. Please try again.';
    },
    [reload, studentId, supabase],
  );

  return { data, failed, reload, send };
}
