/**
 * What the owner still has to decide for the privacy policy (app/privacy/page.tsx).
 * These are suggestions. While `draft` is true the page says so, marks them in
 * yellow and stays out of Google. Change `updated` whenever the policy changes.
 */
export const PRIVACY = {
  draft: true,
  updated: '25 December 2026',
  /** How fast an account is deleted once someone asks. */
  deletedWithin: '30 days',
  /** ID card photos, after a student stops riding without asking to be deleted. */
  idPhotosKept: '3 months',
  /** The list of fees paid, after the account is gone. */
  feesKept: '6 years',
};
