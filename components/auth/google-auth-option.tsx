'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { friendlyAuthError } from '@/lib/auth/form';
import GoogleButton from '@/components/auth/google-button';
import { Alert } from '@/components/auth/form-ui';
import { startGoogleSignIn, type AuthPortal } from '@/lib/auth/google';

export type { AuthPortal };

export default function GoogleAuthOption({
  portal,
  disabled = false,
  label,
  divider = 'or continue with email',
}: {
  portal: AuthPortal;
  disabled?: boolean;
  label?: string;
  divider?: string;
}) {
  const [supabase] = useState(() => createClient());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  return (
    <div className="mb-5">
      <GoogleButton onClick={() => void start()} loading={loading} disabled={disabled} label={label} />
      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      <div className="mt-5 flex items-center gap-3 text-[13.5px] text-zinc-400">
        <span aria-hidden="true" className="h-px flex-1 bg-zinc-800" />
        {divider}
        <span aria-hidden="true" className="h-px flex-1 bg-zinc-800" />
      </div>
    </div>
  );
}
