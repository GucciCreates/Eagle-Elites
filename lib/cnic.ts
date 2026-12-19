/** Adds the dashes while someone types: 6110112345671 becomes 61101-1234567-1. B-Form numbers look the same. */
export function formatCnic(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 13);
  return [digits.slice(0, 5), digits.slice(5, 12), digits.slice(12)].filter(Boolean).join('-');
}

/** The number with its dashes, or null while it doesn't have all 13 digits. */
export function normalizeCnic(value: string) {
  return value.replace(/\D/g, '').length === 13 ? formatCnic(value) : null;
}

export const RELATIONS = ['Father', 'Mother', 'Guardian', 'Sibling', 'Spouse', 'Other'];

/** "Father’s", "Mother’s"... anyone else is "Guardian’s". */
export function relationPossessive(relation: string | null | undefined) {
  return `${relation && relation !== 'Other' ? relation : 'Guardian'}’s`;
}
