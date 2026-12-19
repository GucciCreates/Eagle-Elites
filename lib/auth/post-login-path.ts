/**
 * Once the sign-up form is in, everything else happens in the dashboard:
 * CNIC photos ('payment_pending'), the office's check ('pending') and rides.
 */
export function getPostLoginPath(status?: string | null) {
  if (status === 'payment_pending' || status === 'pending' || status === 'active') return '/dashboard';
  if (status === 'rejected') return '/onboarding/pending';
  return '/onboarding/profile';
}
