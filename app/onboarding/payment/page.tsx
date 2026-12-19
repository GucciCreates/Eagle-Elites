import { redirect } from 'next/navigation';

/** Sign-up has no payment step any more; old links open the dashboard. */
export default function OnboardingPayment() {
  redirect('/dashboard');
}
