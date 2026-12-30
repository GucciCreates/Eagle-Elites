import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/auth/form-ui';
import GoogleButton from '@/components/auth/google-button';
import { createClient } from '@/lib/supabase/client';
import { forgetError, startWebLogin, useWebLogin, type Provider } from './web-login';

// In place of components/auth/google-auth-option.tsx.

const IPHONE = () => Capacitor.getPlatform() === 'ios';

/**
 * An iPhone app with Google's login must offer Apple's too (Apple's rule 4.8). So on an iPhone neither shows
 * until Apple's is switched on in Supabase. Nothing in the app needs to change on that day.
 */
function useProviders(): Provider[] {
  const [providers, setProviders] = useState<Provider[]>(() => (IPHONE() ? [] : ['google']));
  useEffect(() => {
    if (!IPHONE()) return;
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! } })
      .then((response) => response.json())
      .then(({ external }) => { if (external?.apple && external.google) setProviders(['apple', 'google']); })
      .catch(() => {});
  }, []);
  return providers;
}

function AppleButton({ onClick, loading, disabled }: { onClick: () => void; loading: boolean; disabled: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={loading || disabled} aria-busy={loading} className="ee-btn ee-btn-ink w-full gap-3">
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="currentColor">
        <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
      </svg>
      <span>{loading ? 'Connecting to Apple…' : 'Continue with Apple'}</span>
    </button>
  );
}

export default function LoginOptions({ disabled = false, hint }: { portal: string; disabled?: boolean; hint?: string }) {
  const [supabase] = useState(() => createClient());
  const providers = useProviders();
  const { busy, error } = useWebLogin();
  useEffect(() => forgetError, []);
  if (!providers.length) return null;
  const start = (provider: Provider) => void startWebLogin(supabase, provider);
  return (
    <div className="mb-5">
      <div className="grid gap-3">
        {providers.includes('apple') && <AppleButton onClick={() => start('apple')} loading={busy === 'apple'} disabled={disabled || !!busy} />}
        <GoogleButton onClick={() => start('google')} loading={busy === 'google'} disabled={disabled || !!busy} />
      </div>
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
