import type { Student } from '@/components/admin/dashboard-types';
import { nextMonth } from '@/lib/admin/accounting';
import { shownEmail } from '@/lib/import/email';
import { fetchAll } from '@/lib/supabase/fetch-all';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Bounded queries for the admin dashboard. Each one fetches what the
 * screens actually show instead of every row ever written.
 */

/** Student columns the admin screens read (profiles also hold private payment and guardian data). */
export const ADMIN_STUDENT_COLUMNS =
  'id, full_name, email, status, fee_status, institution, route_id, departure_group_id, cnic_last4, user_type, pickup_area, payment_proof_url, phone, photo_path, gender, guardian_name, guardian_phone, guardian_relation, fee_start_date, fee_due_date, fee_extended_until, wants_ac, routes!profiles_route_id_fkey(name)';

/** How many days of past departure slots load up front. Older dates load when picked. */
export const SLOT_HISTORY_DAYS = 14;
/** Resolved, already-read help messages kept on screen (open or unread ones always load). */
export const CLOSED_MESSAGE_LIMIT = 100;
export const ANNOUNCEMENT_LIMIT = 100;

/** ISO date `days` before `isoDate` (both YYYY-MM-DD). */
export function shiftIsoDate(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Merge row lists, keeping the first copy of each key and the original order. */
export function mergeUnique<T>(lists: T[][], key: (row: T) => string): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const list of lists) {
    for (const row of list) {
      const id = key(row);
      if (seen.has(id)) continue;
      seen.add(id);
      merged.push(row);
    }
  }
  return merged;
}

export async function fetchAdminStudents(supabase: SupabaseClient) {
  // A page at a time, so the list never stops at 1,000 riders. Ordered by
  // name, then id, so no rider is skipped or repeated between pages.
  const read = async (columns: string) => {
    const rows = await fetchAll<Record<string, unknown>>((from, to) =>
      supabase.from('profiles').select(columns).eq('role', 'student').order('full_name').order('id').range(from, to) as unknown as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>,
    );
    return rows.data ? { ...rows, data: rows.data.map((rider) => ({ ...rider, email: shownEmail(rider.email as string | null) })) } : rows;
  };
  const narrow = await read(ADMIN_STUDENT_COLUMNS);
  if (!narrow.error) return narrow;
  // An optional column missing in this project: fall back to the old query
  // rather than showing an empty student list.
  return read('*, routes!profiles_route_id_fkey(name)');
}

/** Every open or unread message (so counts stay right) plus the latest closed ones. */
export async function fetchHelpMessages(supabase: SupabaseClient) {
  const columns = '*, profiles(full_name, email)';
  const [active, closed] = await Promise.all([
    supabase
      .from('help_messages')
      .select(columns)
      .or('status.neq.resolved,admin_read_at.is.null')
      .order('created_at', { ascending: false }),
    supabase
      .from('help_messages')
      .select(columns)
      .eq('status', 'resolved')
      .not('admin_read_at', 'is', null)
      .order('created_at', { ascending: false })
      .limit(CLOSED_MESSAGE_LIMIT),
  ]);
  const error = active.error ?? closed.error;
  if (error) return { data: null, error };
  const rows = mergeUnique(
    [(active.data ?? []) as { id: string; created_at: string }[], (closed.data ?? []) as { id: string; created_at: string }[]],
    (row) => row.id,
  ).sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    .map((row) => { const { profiles: from } = row as { profiles?: { email?: string | null } | null }; return from ? { ...row, profiles: { ...from, email: shownEmail(from.email) } } : row; });
  return { data: rows, error: null };
}

export function fetchAnnouncements(supabase: SupabaseClient) {
  return supabase
    .from('notifications')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .limit(ANNOUNCEMENT_LIMIT);
}

/** Departure slots dated `from` onwards (`to` limits it to a range). */
export function fetchDepartureSlots(supabase: SupabaseClient, from: string, to?: string) {
  let query = supabase.from('departure_slots').select('*').gte('slot_date', from);
  if (to) query = query.lte('slot_date', to);
  return query.order('slot_date', { ascending: false }).order('slot_number', { ascending: true });
}

type FeePaymentRow = { student_id: string; fee_month: string; period_start: string | null; paid_on: string | null; amount: number; recorded_at: string };

/** Payments received in one calendar month (YYYY-MM), newest first. */
export async function fetchFeePayments(supabase: SupabaseClient, month: string) {
  const { data, error } = await fetchAll<FeePaymentRow>((from, to) =>
    supabase
      .from('fee_payments')
      .select('student_id, fee_month, period_start, paid_on, amount, recorded_at')
      .gte('paid_on', `${month}-01`)
      .lt('paid_on', nextMonth(month))
      .order('paid_on', { ascending: false })
      .order('id')
      .range(from, to),
  );
  return error ? { data: null, error } : { data, error: null };
}

/** These students' fee dates and status, after a payment, more time or an approval. */
export async function fetchFeeFields(supabase: SupabaseClient, ids: string[]) {
  const { data } = await supabase
    .from('profiles')
    .select('id, status, route_id, fee_status, fee_start_date, fee_due_date, fee_extended_until, routes!profiles_route_id_fkey(name)')
    .in('id', ids);
  return (data ?? []) as unknown as Partial<Student>[];
}
