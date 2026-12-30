import { formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';

/**
 * The ride rules a student accepts at sign-up (and existing students accept
 * once in the app). Only rules the office already uses are listed; the
 * numbers come from the operations settings. Bump RIDE_AGREEMENT_VERSION
 * when the wording changes so everyone is asked again.
 */
export const RIDE_AGREEMENT_VERSION = 4;

export type AgreementSettings = { waitMinutes: number; graceDays: number };

export function rideRules({ waitMinutes, graceDays }: AgreementSettings) {
  return [
    {
      title: 'Be at your stop on time',
      text: `The van waits ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} after the driver says they're here. Then it has to go on for the other riders.`,
    },
    {
      title: 'Tell us when you won’t ride',
      text: 'If you’re not coming, say so in the app as early as you can. The app shows until when you can change your times.',
    },
    {
      title: 'Reserve, then pay every month',
      text: `${formatPkr(RESERVE_FEE)} reserves your seat. Your fee day is the day you start: start on the 15th and you pay on the 15th of every month. You have ${graceDays === 0 ? 'that day' : `${graceDays} day${graceDays === 1 ? '' : 's'} after it`} to pay. If a fee stays unpaid, the office can pause your rides.`,
    },
    {
      title: 'Ride safely and respectfully',
      text: 'Treat the driver and other riders with respect. If anything feels unsafe, call the office.',
    },
  ];
}
