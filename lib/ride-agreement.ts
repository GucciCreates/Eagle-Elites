/**
 * The ride rules a student accepts at sign-up (and existing students accept
 * once in the app). Only rules the office already uses are listed; the
 * numbers come from the operations settings. Bump RIDE_AGREEMENT_VERSION
 * when the wording changes so everyone is asked again.
 */
export const RIDE_AGREEMENT_VERSION = 3;

export type AgreementSettings = { waitMinutes: number; cutoff: string; graceDays: number };

export function rideRules({ waitMinutes, cutoff, graceDays }: AgreementSettings) {
  return [
    {
      title: 'Be at your stop on time',
      text: `The van waits ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} after the driver says they're here. Keeping it waiting longer costs 5 points. Not turning up without telling us costs 10.`,
    },
    {
      title: 'Tell us when you won’t ride',
      text: `Mark a day “not riding” in the app by ${cutoff} the night before. Later than that, the first two in a month are free, then each costs 5 points.`,
    },
    {
      title: 'Your score is fair',
      text: 'Everyone starts each month at 100 points. If the van was more than 5 minutes late you lose nothing, and you can appeal once each time you lose points. Under 50, the office calls you.',
    },
    {
      title: 'Ride first, pay every month',
      text: `Your fee day is the day you start: start on the 15th and you pay on the 15th of every month. You have ${graceDays === 0 ? 'that day' : `${graceDays} day${graceDays === 1 ? '' : 's'} after it`} to pay. If a fee stays unpaid, the office can pause your rides. Put your payment reference in the transfer.`,
    },
    {
      title: 'Ride safely and respectfully',
      text: 'Treat the driver and other riders with respect. If anything feels unsafe, use SOS in the app or call the office.',
    },
  ];
}
