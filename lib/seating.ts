/** Female / Male, for seating: women and men ride in the same van, women in front where possible. */
export type Gender = 'female' | 'male' | null;

export const genderWord = (gender: string | null | undefined) => (gender === 'female' ? 'Female' : gender === 'male' ? 'Male' : null);

/** "6 women, 8 men", and how many haven't said yet. Empty when nobody has. */
export function seatingCount(riders: { gender?: string | null }[]) {
  const women = riders.filter((rider) => rider.gender === 'female').length;
  const men = riders.filter((rider) => rider.gender === 'male').length;
  if (!women && !men) return '';
  const unknown = riders.length - women - men;
  return [`${women} ${women === 1 ? 'woman' : 'women'}`, `${men} ${men === 1 ? 'man' : 'men'}`, ...(unknown ? [`${unknown} not said`] : [])].join(', ');
}

/** Worth suggesting only when both are on board. */
export const womenInFront = (riders: { gender?: string | null }[]) => riders.some((rider) => rider.gender === 'female') && riders.some((rider) => rider.gender === 'male');
