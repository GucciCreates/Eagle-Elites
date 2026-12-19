export type RejectionReason = {
  code: string;
  label: string;
  message: string;
  fix: string;
};

/** One-click reasons for the admin; `fix` tells the student what to do. */
export const REJECTION_REASONS: RejectionReason[] = [
  {
    code: 'cnic_mismatch',
    label: 'CNIC does not match',
    message: 'The name or number on the CNIC does not match your details.',
    fix: 'Correct your name or CNIC number, or send photos of the right card.',
  },
  {
    code: 'details_invalid',
    label: 'Details incorrect',
    message: 'Some of your profile details are missing or incorrect.',
    fix: 'Check your CNIC number, phone numbers and guardian details.',
  },
  {
    code: 'route_unavailable',
    label: 'Route not available',
    message: 'The selected route or pickup point is not available.',
    fix: 'Pick a different route or pickup point.',
  },
  {
    code: 'other',
    label: 'Other',
    message: '',
    fix: 'Read the note from our team and update your application.',
  },
];

export function findRejectionReason(code: string | null | undefined) {
  return REJECTION_REASONS.find((r) => r.code === code) ?? null;
}
