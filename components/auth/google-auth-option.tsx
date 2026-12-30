'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { friendlyAuthError } from '@/lib/auth/form';
import GoogleButton from '@/components/auth/google-button';
import { Alert } from '@/components/auth/form-ui';
import { startGoogleSignIn, type AuthPortal } from '@/lib/auth/google';
import { openOutside, useInsideAnotherApp } from '@/lib/auth/this-browser';

export type { AuthPortal };

export default function GoogleAuthOption({
  portal,
  disabled = false,
  hint,
}: {
  portal: AuthPortal;
  disabled?: boolean;
  /** A line under the button, such as "You used Google last time." */
  hint?: string;
}) {
  const [supabase] = useState(() => createClient());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const insideApp = useInsideAnotherApp();

  const start = async () => {
    if (loading || disabled) return;
    setLoading(true);
    setError('');

    try {
      await startGoogleSignIn(supabase, portal);
    } catch (reason) {
      setError(
        friendlyAuthError(
          reason,
          'Google sign in is unavailable right now. Please use your email and password.',
        ),
      );
      setLoading(false);
    }
  };

  if (insideApp) {
    const outside = openOutside(new URL(window.location.href), navigator.userAgent);
    return (
      <div className="mb-5">
        <Alert tone="info">
          Google sign-in doesn’t work inside this app.{' '}
          {outside ? 'Open this page in your browser first, or use your email below.' : 'Tap the menu (•••) and choose “Open in browser”, or use your email below.'}
          {outside && <a href={outside} className="ee-btn ee-btn-light mt-3 w-full">Open in my browser</a>}
        </Alert>
      </div>
    );
  }

  return (
    <div className="mb-5">
      <GoogleButton onClick={() => void start()} loading={loading} disabled={disabled} />
      {hint && !error && <p role="status" className="mt-2 text-center text-sm text-zinc-400">{hint}</p>}
      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      <div className="mt-5 flex items-center gap-3 text-[13.5px] text-zinc-400">
        <span aria-hidden="true" className="h-px flex-1 bg-zinc-800" />
        or use your email
        <span aria-hidden="true" className="h-px flex-1 bg-zinc-800" />
      </div>
    </div>
  );
}
