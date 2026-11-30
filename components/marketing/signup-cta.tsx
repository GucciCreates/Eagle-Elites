'use client';

import Link from 'next/link';
import Icon from '@/components/ui/icons';
import { useSessionDestination } from '@/lib/auth/use-session-destination';

/**
 * The page's closing action: one primary button. Google and email sign-up
 * are both offered on the next screen, so the choice isn't made here.
 */
export default function SignupCta() {
  const session = useSessionDestination();
  const signedIn = session.state === 'signed-in';

  return (
    <div className="flex w-full max-w-sm flex-col gap-3" data-page-cta>
      <Link prefetch={false} href={signedIn ? session.href : '/auth/signup'} className="ee-btn ee-btn-primary ee-btn-lg">
        {signedIn ? session.label : 'Reserve my seat'} <Icon name="arrow-right" size={18} />
      </Link>
      <p className="text-[15px] text-zinc-300">
        {signedIn ? (
          'You’re signed in. Pick up right where you left off.'
        ) : (
          <>
            Already riding with us?{' '}
            <Link prefetch={false} href="/auth/login" className="font-semibold text-yellow-200 underline-offset-4 hover:underline">
              Log in
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
