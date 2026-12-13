import type { SupabaseClient } from '@supabase/supabase-js';
import { sharedRequest } from '@/lib/admin/shared-request';

/*
 * Questions more than one Today card asks. Each selects the columns every
 * caller needs, so the cards share one request instead of asking twice.
 */

/** Today's trips: the van board and the morning checklist. */
export const todayTrips = (supabase: SupabaseClient, today: string) =>
  sharedRequest(`trips:${today}`, () =>
    supabase
      .from('daily_assignments')
      .select('student_id, coaster_id, driver_id, driver_name, route_id, seat_confirmed, attendance_status, coasters(coaster_number)')
      .eq('assignment_date', today)
      .limit(5000),
  );

/** Fee payments recorded for a month ("2026-12-01"): Needs you and the money strip. */
export const monthPayments = (supabase: SupabaseClient, month: string) =>
  sharedRequest(`payments:${month}`, () => supabase.from('fee_payments').select('student_id, amount, recorded_at').eq('fee_month', month).limit(10000));

/** How many payment receipts wait to be checked: Needs you and the money strip. */
export const pendingReceiptCount = (supabase: SupabaseClient) =>
  sharedRequest('receipts:pending', () => supabase.from('fee_receipts').select('id', { count: 'exact', head: true }).eq('status', 'pending'));

/** Problems drivers reported today: "Needs you" and the morning checklist. */
export const todayProblems = (supabase: SupabaseClient, today: string) =>
  sharedRequest(`problems:${today}`, () =>
    supabase
      .from('trip_events')
      .select('id, driver_id, leg, problem_type, note, created_at, resolved_at, riders_notified')
      .eq('trip_date', today)
      .eq('kind', 'problem')
      .order('created_at', { ascending: false }),
  );
