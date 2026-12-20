import type { SupabaseClient } from '@supabase/supabase-js';

export type OperationsSettings = {
  /** Last time (Pakistan, HH:MM) to change tomorrow's "not riding". */
  skip_cutoff: string;
  /** Publish tomorrow's plan automatically each evening. */
  auto_plan: boolean;
  /** Send riders a WhatsApp message when the driver taps a trip status. */
  trip_whatsapp: boolean;
  /** Minutes the van waits at a stop after the driver taps "I'm here". */
  wait_minutes: number;
  /** Days a student has to pay after their own due date (ride first, pay later). */
  fee_grace_days: number;
  /** Discount for a clean month (score 70 or more, fee on time); null until the owner decides. */
  clean_month_discount_pkr: number | null;
  /** The day before a ride, pickup times can be chosen or changed until this time. */
  pickup_cutoff: string;
  /** On the day, return times close at this time… */
  return_cutoff: string;
  /** …except returns from `late_return_from` onward, which close at this time. */
  late_return_cutoff: string;
  late_return_from: string;
  /** Fewer students than this on a home route: the board suggests sharing a neighbour's van. 0 = never. */
  small_group: number;
};

export const DEFAULT_OPERATIONS_SETTINGS: OperationsSettings = {
  skip_cutoff: '21:00',
  auto_plan: true,
  trip_whatsapp: true,
  wait_minutes: 3,
  fee_grace_days: 3,
  clean_month_discount_pkr: null,
  pickup_cutoff: '21:00',
  return_cutoff: '10:00',
  late_return_cutoff: '13:20',
  late_return_from: '14:00',
  small_group: 5,
};

/**
 * Tomorrow's plan is published at 9:30 PM (vercel.json: 16:30 UTC). The
 * evening cutoffs must close before it, or riders could still change tomorrow
 * after their van was planned.
 */
export const PLAN_TIME = '21:30';
export const LATEST_EVENING_CUTOFF = '21:15';
const evening = (value: string) => (value > LATEST_EVENING_CUTOFF ? LATEST_EVENING_CUTOFF : value);

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const clock = (value: unknown, fallback: string) => (typeof value === 'string' && CLOCK.test(value) ? value : fallback);

const wholeIn = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;

export function parseOperationsSettings(value: unknown): OperationsSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof OperationsSettings, unknown>>;
  const d = DEFAULT_OPERATIONS_SETTINGS;
  return {
    skip_cutoff: evening(clock(v.skip_cutoff, d.skip_cutoff)),
    auto_plan: typeof v.auto_plan === 'boolean' ? v.auto_plan : DEFAULT_OPERATIONS_SETTINGS.auto_plan,
    trip_whatsapp: typeof v.trip_whatsapp === 'boolean' ? v.trip_whatsapp : DEFAULT_OPERATIONS_SETTINGS.trip_whatsapp,
    wait_minutes: wholeIn(v.wait_minutes, 1, 15) ?? DEFAULT_OPERATIONS_SETTINGS.wait_minutes,
    fee_grace_days: wholeIn(v.fee_grace_days, 0, 15) ?? DEFAULT_OPERATIONS_SETTINGS.fee_grace_days,
    clean_month_discount_pkr: wholeIn(v.clean_month_discount_pkr, 1, 100000),
    pickup_cutoff: evening(clock(v.pickup_cutoff, d.pickup_cutoff)),
    return_cutoff: clock(v.return_cutoff, d.return_cutoff),
    late_return_cutoff: clock(v.late_return_cutoff, d.late_return_cutoff),
    late_return_from: clock(v.late_return_from, d.late_return_from),
    small_group: wholeIn(v.small_group, 0, 15) ?? d.small_group,
  };
}

/** Reads the operations settings; null when the row is not there yet. */
export async function fetchOperationsSettings(supabase: SupabaseClient): Promise<OperationsSettings | null> {
  const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'operations').maybeSingle();
  if (error || !data) return null;
  return parseOperationsSettings(data.value);
}

/** "21:00" → "9:00 PM" */
export function formatClock(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
