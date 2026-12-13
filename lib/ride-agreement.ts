/**
 * The ride rules a student accepts at sign-up (and existing students accept
 * once in the app). Only rules the office already uses are listed; the
 * numbers come from the operations settings. Bump RIDE_AGREEMENT_VERSION
 * when the wording changes so everyone is asked again.
 */
export const RIDE_AGREEMENT_VERSION = 2;

export type AgreementSettings = { waitMinutes: number; cutoff: string; feeDueDay: number };

export const ordinal = (day: number) => {
  const tail = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  return `${day}${tail}`;
};

export function rideRules({ waitMinutes, cutoff, feeDueDay }: AgreementSettings) {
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
      title: 'Pay by the due date',
      text: `The month’s fee is due by the ${ordinal(feeDueDay)}. Put your payment reference in the transfer so we can match it.`,
    },
    {
      title: 'Ride safely and respectfully',
      text: 'Treat the driver and other riders with respect. If anything feels unsafe, use SOS in the app or call the office.',
    },
  ];
}
