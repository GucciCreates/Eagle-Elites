import { redirect } from 'next/navigation';

/** Sign-up has no payment step any more; old links open the photos step. */
export default function OnboardingPayment() {
  redirect('/onboarding/photos');
}
