/** Mirrors public.onboarding_amount_due(): there is no reservation fee. */
export const AC_SURCHARGE = 500;

export function monthlyFee(routePrice: number, wantsAc: boolean) {
  return routePrice + (wantsAc ? AC_SURCHARGE : 0);
}

export { formatPkr } from '@/lib/money';

/** Applications are usually reviewed within this window (business hours). */
export const EXPECTED_REVIEW_HOURS = 24;
