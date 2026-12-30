/**
 * The page for each step: the form, then CNIC photos ('payment_pending') and
 * the office's check ('pending') on one page, then the approved student's own.
 */
export function getPostLoginPath(status?: string | null) {
  if (status === 'payment_pending' || status === 'pending') return '/onboarding/photos';
  if (status === 'active') return '/dashboard';
  if (status === 'rejected') return '/onboarding/pending';
  return '/onboarding/profile';
}
