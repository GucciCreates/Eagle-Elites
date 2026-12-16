import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Starts the month's fees: students marked paid with nothing recorded for the
 * new month go back to unpaid (roll_fee_month in 20261217000000_fees_and_roles.sql).
 * It runs once a month however often it is called, so the daily and monthly
 * jobs both call it and a missed day heals itself. Never throws.
 */
export async function rollFeeMonth(service: SupabaseClient): Promise<Record<string, unknown> | null> {
  try {
    const { data, error } = await service.rpc('roll_fee_month');
    if (error) {
      console.info('[cron] fee month not rolled:', error.message);
      return null;
    }
    return (data ?? null) as Record<string, unknown> | null;
  } catch {
    return null;
  }
}
