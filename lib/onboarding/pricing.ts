/**
 * What a new student pays to reserve a seat, before the full monthly fee.
 * Wording only: the office collects it by hand, and nothing in the app or in
 * public.onboarding_amount_due() charges or tracks it.
 */
export const RESERVE_FEE = 1000;

export const AC_SURCHARGE = 500;

export function monthlyFee(routePrice: number, wantsAc: boolean) {
  return routePrice + (wantsAc ? AC_SURCHARGE : 0);
}

export { formatPkr } from '@/lib/money';

/** Applications are usually reviewed within this window (business hours). */
export const EXPECTED_REVIEW_HOURS = 24;
