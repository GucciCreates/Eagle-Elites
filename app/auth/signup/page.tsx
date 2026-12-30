'use client';

import type { User } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthShell from '@/components/auth/auth-shell';
import GoogleAuthOption from '@/components/auth/google-auth-option';
import {
  Alert,
  Field,
  PasswordStrength,
  SubmitButton,
  linkClass,
} from '@/components/auth/form-ui';
import EmailField from '@/components/auth/email-field';
import { destinationFor } from '@/lib/auth/destination';
import {
  AUTH_NOTICES,
  PASSWORD_MIN_LENGTH,
  friendlyAuthError,
  normalizeEmail,
  suggestEmail,
  validateEmail,
  validateNewPassword,
} from '@/lib/auth/form';
import { carryEmail, keepSentTo, rememberLogin, sentToBefore } from '@/lib/auth/this-browser';
import { useSkipLogin } from '@/lib/auth/use-skip-login';
import { createClient } from '@/lib/supabase/client';
import { usePickedRide } from '@/lib/onboarding/use-picked-ride';
import VisitBeacon from '@/components/marketing/visit-beacon';
import EmailCode from '@/components/auth/email-code';
import ResendEmailButton from '@/components/auth/resend-email-button';
import Stepper from '@/components/onboarding/stepper';

type Errors = {
  name?: string;
  email?: string;
  password?: string;
};

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [taken, setTaken] = useState(false);
  /** The email that looks misspelled, and the one they said is right. */
  const [askEmail, setAskEmail] = useState(false);
  const keptEmail = useRef('');
  /** Made, but its profile isn't yet: pressing the button again only finishes that. */
  const account = useRef<User | null>(null);

  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const ride = usePickedRide(supabase);
  useSkipLogin(supabase, 'student');

  // Back from the inbox, or the page loaded again: they are still waiting for the same email.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSentTo(sentToBefore());
  }, []);
  const waitFor = (address: string) => {
    keepSentTo(address);
    setSentTo(address);
  };

  const validate = (): Errors => ({
    name: name.trim() ? undefined : 'Enter your full name.',
    email: validateEmail(email),
    password: validateNewPassword(password),
  });

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setTaken(false);

    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    // A misspelled address can never get a new password, so ask once.
    if (suggestEmail(email) && keptEmail.current !== email) return setAskEmail(true);

    const cleanEmail = normalizeEmail(email);
    setLoading(true);

    try {
      if (!account.current) {
        const { data, error: authError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            // The confirmation link signs the student in and opens onboarding.
            emailRedirectTo: `${window.location.origin}/auth/confirm`,
            // Kept with the account so the profile can be created after the
            // email is confirmed (there is no session to create it before).
            data: { full_name: name.trim() },
          },
        });
        if (authError) throw authError;
        // Supabase returns a user with no identities when the email is taken.
        if (!data.user || data.user.identities?.length === 0) throw new Error('User already registered');
        rememberLogin('email');
        if (!data.session) {
          waitFor(cleanEmail);
          setLoading(false);
          return;
        }
        account.current = data.user;
      }

      // Email confirmation is off: signed in already, so this creates the profile now.
      const destination = await destinationFor(supabase, account.current, 'student');
      if (!destination.ok) throw new Error(AUTH_NOTICES[destination.reason].text);
      router.push(destination.path);
    } catch (err) {
      const message = friendlyAuthError(err, 'Sign up failed. Please try again.');
      setTaken(message.includes('already exists'));
      setError(message);
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthShell
        panel="signup"
        ride={ride}
        title="Check your email"
        subtitle={
          <>
            We sent a confirmation link to{' '}
            <span className="font-medium text-white">{sentTo}</span>. Open it
            and you&apos;ll go straight to choosing your ride.
          </>
        }
      >
        <Alert tone="info">
          Can&apos;t find it? Check your spam or promotions folder. Emails can
          take a few minutes.
        </Alert>
        <EmailCode email={sentTo} />
        <ResendEmailButton email={sentTo} />
        <Link href="/auth/login" className="ee-btn ee-btn-secondary mt-3 w-full">
          I&apos;ve confirmed, log in
        </Link>
        <button
          type="button"
          onClick={() => waitFor('')}
          className={`mt-4 w-full text-center text-sm ${linkClass}`}
        >
          Use a different email
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      panel="signup"
      ride={ride}
      header={<Stepper current={1} />}
      title="Create your account"
      subtitle="It takes about five minutes."
      filled={[name.trim().length > 1, !validateEmail(email), !validateNewPassword(password)]}
      footer={
        <>
          Already have an account?{' '}
          <Link href="/auth/login" className={linkClass}>
            Log in
          </Link>
        </>
      }
    >
      {error && (
        <Alert tone="error">
          {error}
          {taken && (
            <Link href="/auth/login" onClick={() => carryEmail(normalizeEmail(email))} className="ee-btn ee-btn-light mt-3 w-full">
              Log in with this email
            </Link>
          )}
        </Alert>
      )}

      <GoogleAuthOption portal="student" disabled={loading} />

      <form onSubmit={handleSignUp} noValidate className="space-y-4">
        <Field
          id="name"
          label="Full name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setErrors((prev) => ({ ...prev, name: undefined }));
          }}
          error={errors.name}
          valid={name.trim().length > 1 && !errors.name}
          placeholder="As on your CNIC"
          required
        />

        <EmailField
          value={email}
          error={errors.email}
          ask={askEmail}
          valid={Boolean(email) && !validateEmail(email) && !errors.email}
          onChange={(value) => {
            setAskEmail(false);
            setEmail(value);
            setErrors((prev) => ({ ...prev, email: undefined }));
          }}
          onError={(found) => setErrors((prev) => ({ ...prev, email: found }))}
          onKeep={() => { keptEmail.current = email; }}
        />

        <Field
          id="password"
          label="Create password"
          password
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={errors.password}
          placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
          minLength={PASSWORD_MIN_LENGTH}
          aria-describedby={password ? 'password-strength' : undefined}
          required
        />
        {password && <div id="password-strength"><PasswordStrength value={password} /></div>}

        <SubmitButton loading={loading} loadingText="Creating account…">
          Create account
        </SubmitButton>
      </form>
      <p className="mt-4 text-center text-sm text-zinc-400">
        What we keep and who sees it:{' '}
        <Link prefetch={false} href="/privacy" target="_blank" className={linkClass}>Privacy policy</Link>
      </p>
      <VisitBeacon step="signup" />
    </AuthShell>
  );
}
