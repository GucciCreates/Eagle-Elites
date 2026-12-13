'use client';

import Link from 'next/link';
import { useState } from 'react';
import GoogleButton from '@/components/auth/google-button';
import Icon from '@/components/ui/icons';
import { friendlyAuthError } from '@/lib/auth/form';
import { startGoogleSignIn } from '@/lib/auth/google';
import { useSessionDestination } from '@/lib/auth/use-session-destination';
import { loadSupabaseClient } from '@/lib/supabase/lazy-client';

/**
 * The page's closing action: sign up with Google or with email. The sign-in
 * SDK is only downloaded once Google is tapped, to keep the page light.
 */
export default function SignupCta() {
  const session = useSessionDestination();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (session.state === 'signed-in') {
    return (
      <div className="shrink-0" data-page-cta>
        <Link prefetch={false} href={session.href} className="ee-btn ee-btn-primary ee-btn-lg w-full sm:w-auto">
          {session.label} <Icon name="arrow-right" size={18} />
        </Link>
      </div>
    );
  }

  const google = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      await startGoogleSignIn(await loadSupabaseClient());
    } catch (reason) {
      setError(friendlyAuthError(reason, 'Google sign-up isn’t available right now. Please use your email.'));
      setLoading(false);
    }
  };

  return (
    <div className="w-full shrink-0 lg:w-auto" data-page-cta>
      <div className="grid gap-3 sm:grid-cols-2">
        <GoogleButton variant="light" onClick={() => void google()} loading={loading} />
        <Link prefetch={false} href="/auth/signup" className="ee-btn ee-btn-primary ee-btn-lg whitespace-nowrap">
          Sign up with email
        </Link>
      </div>
      {error && <p role="alert" className="mt-3 text-[15px] text-red-200">{error}</p>}
      <p className="mt-3 text-[15px] text-zinc-300 lg:text-right">
        Already riding with us?{' '}
        <Link prefetch={false} href="/auth/login" className="font-semibold text-yellow-200 underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
