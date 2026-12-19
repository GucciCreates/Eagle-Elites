import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Turns "paid" into "unpaid" for students whose fee date has arrived
 * (refresh_fee_status in 20261221000000_cnic_and_own_fee_dates.sql). Safe to
 * run any time, so the morning and evening jobs both call it and a missed run
 * heals itself. Returns how many changed; never throws.
 */
export async function refreshFeeStatus(service: SupabaseClient): Promise<number | null> {
  try {
    const { data, error } = await service.rpc('refresh_fee_status');
    if (error) {
      console.info('[cron] fee status not refreshed:', error.message);
      return null;
    }
    return typeof data === 'number' ? data : 0;
  } catch {
    return null;
  }
}
