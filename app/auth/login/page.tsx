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
import RoleLinks from '@/components/auth/role-links';
import EmailCode from '@/components/auth/email-code';
import EmailField from '@/components/auth/email-field';
import ResendEmailButton from '@/components/auth/resend-email-button';
import { destinationFor } from '@/lib/auth/destination';
import {
  AUTH_NOTICES,
  friendlyAuthError,
  normalizeEmail,
  takeAuthNotice,
  validateEmail,
} from '@/lib/auth/form';
import { carriedEmail, carryEmail, keepSentTo, rememberLogin, useLastLogin } from '@/lib/auth/this-browser';
import { useSkipLogin } from '@/lib/auth/use-skip-login';
import { createClient } from '@/lib/supabase/client';

type Errors = { email?: string; password?: string };

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ tone: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [unconfirmed, setUnconfirmed] = useState('');
  const [wrong, setWrong] = useState(false);
  const lastLogin = useLastLogin();
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  useSkipLogin(supabase, 'student');

  useEffect(() => {
    const found = takeAuthNotice();
    /* eslint-disable react-hooks/set-state-in-effect */
    if (found) setNotice(found);
    setEmail((typed) => typed || carriedEmail());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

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
    setWrong(false);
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
      rememberLogin('email');
      keepSentTo('');
      router.push(destination.path);
    } catch (err) {
      if (signedIn) await supabase.auth.signOut();
      const text = err instanceof Error ? err.message.toLowerCase() : '';
      if (text.includes('email not confirmed')) setUnconfirmed(normalizeEmail(email));
      setWrong(text.includes('invalid login credentials'));
      setError(friendlyAuthError(err, 'Login failed. Please try again.'));
      setLoading(false);
    }
  };

  return (
    <AuthShell
      panel="login"
      title="Welcome back"
      subtitle="Log in to see your rides and fees."
      filled={[!validateEmail(email), Boolean(password)]}
      footer={
        <>
          New here?{' '}
          <Link href="/auth/signup" className={linkClass}>
            Reserve a seat
          </Link>
          <RoleLinks current="student" />
        </>
      }
    >
      {notice && !error && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {unconfirmed && (
        <>
          <EmailCode email={unconfirmed} />
          <ResendEmailButton email={unconfirmed} className="mb-5" />
        </>
      )}

      <GoogleAuthOption
        portal="student"
        disabled={loading}
        hint={wrong ? 'Did you join with Google? Then use this button.' : lastLogin === 'google' ? 'You used Google last time.' : undefined}
      />

      <form onSubmit={handleLogin} noValidate className="space-y-4">
        <EmailField
          value={email}
          error={errors.email}
          onChange={(value) => {
            setEmail(value);
            setErrors((prev) => ({ ...prev, email: undefined }));
          }}
          onError={(found) => setErrors((prev) => ({ ...prev, email: found }))}
        />

        <Field
          id="password"
          label="Password"
          password
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={errors.password}
          placeholder="Your password"
          required
          labelAction={
            <Link href="/auth/reset-password" onClick={() => carryEmail(normalizeEmail(email))} className={`text-sm ${linkClass}`}>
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
