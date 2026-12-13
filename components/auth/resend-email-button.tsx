'use client';

import { useEffect, useState } from 'react';
import { friendlyAuthError } from '@/lib/auth/form';
import { createClient } from '@/lib/supabase/client';

/** Seconds to wait between resends, so nobody trips Supabase's email limit. */
const COOLDOWN = 60;

/** Sends the sign-up confirmation email again. */
export default function ResendEmailButton({ email, className = '' }: { email: string; className?: string }) {
  const [supabase] = useState(() => createClient());
  const [wait, setWait] = useState(0);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  const resend = async () => {
    if (state === 'sending' || wait > 0) return;
    setState('sending');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm` },
    });
    if (error) {
      setState('error');
      setMessage(friendlyAuthError(error, 'We couldn’t send the email. Please try again in a minute.'));
      return;
    }
    setState('sent');
    setMessage(`Sent again to ${email}.`);
    setWait(COOLDOWN);
  };

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => void resend()}
        disabled={state === 'sending' || wait > 0}
        aria-busy={state === 'sending'}
        className="ee-btn ee-btn-secondary w-full"
      >
        {state === 'sending' ? 'Sending…' : wait > 0 ? `Resend email in ${wait}s` : 'Resend confirmation email'}
      </button>
      <p role="status" className={`mt-2 min-h-5 text-center text-[13px] ${state === 'error' ? 'text-red-300' : 'text-zinc-400'}`}>
        {message}
      </p>
    </div>
  );
}
