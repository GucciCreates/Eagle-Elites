'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthShell from '@/components/auth/auth-shell';
import GoogleAuthOption from '@/components/auth/google-auth-option';
import {
  Alert,
  Field,
  SubmitButton,
  linkClass,
} from '@/components/auth/form-ui';
import ResendEmailButton from '@/components/auth/resend-email-button';
import { destinationFor } from '@/lib/auth/destination';
import {
  AUTH_NOTICES,
  friendlyAuthError,
  normalizeEmail,
  takeAuthNotice,
  validateEmail,
} from '@/lib/auth/form';
import { createClient } from '@/lib/supabase/client';

type Errors = { email?: string; password?: string };

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ tone: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [unconfirmed, setUnconfirmed] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  useEffect(() => {
    const found = takeAuthNotice();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (found) setNotice(found);
  }, []);

  // The demo lives on its own public page and never touches the real session.
  const handleDemoLogin = () => router.push('/demo');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const nextErrors: Errors = {
      email: validateEmail(email),
      password: password ? undefined : 'Enter your password.',
    };
    setErrors(nextErrors);
    if (nextErrors.email || nextErrors.password) return;

    setNotice(null);
    setUnconfirmed('');
    setLoading(true);
    let signedIn = false;
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword(
        {
          email: normalizeEmail(email),
          password,
        },
      );

      if (authError) throw authError;
      signedIn = true;

      const destination = await destinationFor(supabase, data.user, 'student');
      if (!destination.ok) throw new Error(AUTH_NOTICES[destination.reason].text);
      router.push(destination.path);
    } catch (err) {
      if (signedIn) await supabase.auth.signOut();
      const text = err instanceof Error ? err.message.toLowerCase() : '';
      if (text.includes('email not confirmed')) setUnconfirmed(normalizeEmail(email));
      setError(friendlyAuthError(err, 'Login failed. Please try again.'));
      setLoading(false);
    }
  };

  const resetHref = `/auth/reset-password${
    email.trim() ? `?email=${encodeURIComponent(normalizeEmail(email))}` : ''
  }`;

  return (
    <AuthShell
      panel="login"
      title="Welcome back"
      subtitle="Log in to see your trip, seat and payments."
      footer={
        <>
          New here?{' '}
          <Link href="/auth/signup" className={linkClass}>
            Reserve a seat
          </Link>
          <p className="mt-3 text-[13px] text-zinc-500">
            Staff:{' '}
            <Link href="/driver/login" className="text-zinc-300 hover:text-white">
              Driver login
            </Link>
            {' · '}
            <Link href="/admin/login" className="text-zinc-300 hover:text-white">
              Admin login
            </Link>
            {' · '}
            <button type="button" onClick={handleDemoLogin} className="py-2.5 text-zinc-300 underline-offset-4 hover:text-white hover:underline">
              Try the demo
            </button>
          </p>
        </>
      }
    >
      {notice && !error && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {unconfirmed && <ResendEmailButton email={unconfirmed} className="mb-5" />}

      <GoogleAuthOption portal="student" disabled={loading} />

      <form onSubmit={handleLogin} noValidate className="space-y-4">
        <Field
          id="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() =>
            email &&
            setErrors((prev) => ({ ...prev, email: validateEmail(email) }))
          }
          error={errors.email}
          placeholder="you@example.com"
          required
        />

        <Field
          id="password"
          label="Password"
          password
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          placeholder="Your password"
          required
          labelAction={
            <Link href={resetHref} className={`-my-2 inline-block py-2 text-xs ${linkClass}`}>
              Forgot password?
            </Link>
          }
        />

        <SubmitButton loading={loading} loadingText="Logging in…">
          Log in
        </SubmitButton>
      </form>

    </AuthShell>
  );
}
