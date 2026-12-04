/**
 * The ride rules a student accepts at sign-up (and existing students accept
 * once in the app). Only rules the office already uses are listed; the
 * numbers come from the operations settings. Bump RIDE_AGREEMENT_VERSION
 * when the wording changes so everyone is asked again.
 */
export const RIDE_AGREEMENT_VERSION = 1;

export type AgreementSettings = { waitMinutes: number; cutoff: string; feeDueDay: number };

export const ordinal = (day: number) => {
  const tail = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  return `${day}${tail}`;
};

export function rideRules({ waitMinutes, cutoff, feeDueDay }: AgreementSettings) {
  return [
    {
      title: 'Be at your stop on time',
      text: `The van waits ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} after the driver says they're here. Keeping it waiting longer is ½ strike. Not turning up without telling us is 1 strike.`,
    },
    {
      title: 'Tell us when you won’t ride',
      text: `Mark a day “not riding” in the app by ${cutoff} the night before. Later than that, the first two in a month are free, then each is ½ strike.`,
    },
    {
      title: 'Strikes are fair',
      text: 'If the van was more than 5 minutes late, you get no strike. Strikes count for 30 days, you can appeal each one once, and three no-shows in a row pause your seat for a week.',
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
