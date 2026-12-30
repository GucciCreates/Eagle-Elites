'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Field, SubmitButton } from '@/components/auth/form-ui';
import { destinationFor } from '@/lib/auth/destination';
import { AUTH_NOTICES, friendlyAuthError } from '@/lib/auth/form';
import { keepSentTo } from '@/lib/auth/this-browser';
import { createClient } from '@/lib/supabase/client';

/**
 * The code in the confirmation email (docs/emails/confirm-signup.html), for
 * when the button there won't open or was opened on another phone. It does the
 * same as the link: confirms the address, signs in, and goes to the next step.
 */
export default function EmailCode({ email }: { email: string }) {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (checking) return;
    const token = code.replace(/\D/g, '');
    if (token.length < 6) {
      setError('Type all the numbers of the code.');
      return;
    }
    setError('');
    setChecking(true);
    let signedIn = false;
    try {
      const { data, error: failed } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
      if (failed) throw failed;
      if (!data.user) throw new Error('');
      signedIn = true;
      const destination = await destinationFor(supabase, data.user, 'student');
      if (!destination.ok) throw new Error(AUTH_NOTICES[destination.reason].text);
      keepSentTo('');
      router.push(destination.path);
    } catch (err) {
      if (signedIn) await supabase.auth.signOut();
      const message = err instanceof Error ? err.message : '';
      setError(!signedIn && /expired|invalid/i.test(message) ? 'That code didn’t work. Check the numbers, or send the email again for a new one.' : friendlyAuthError(err, 'We couldn’t check the code. Please try again.'));
      setChecking(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mb-5 border-b border-white/10 pb-5">
      {error && <Alert tone="error">{error}</Alert>}
      <Field
        id="email-code"
        label="Does the email show a code? Type it here"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={12}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder="482 910"
      />
      <div className="mt-3"><SubmitButton loading={checking} loadingText="Checking…">Confirm my email</SubmitButton></div>
    </form>
  );
}
