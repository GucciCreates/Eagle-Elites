'use client';

import { useState } from 'react';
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
import {
  PASSWORD_MIN_LENGTH,
  friendlyAuthError,
  normalizeEmail,
  validateEmail,
  validateNewPassword,
} from '@/lib/auth/form';
import { createClient } from '@/lib/supabase/client';
import { usePickedRide } from '@/lib/onboarding/use-picked-ride';
import VisitBeacon from '@/components/marketing/visit-beacon';
import Stepper from '@/components/onboarding/stepper';
import EmailCode from '@/components/auth/email-code';
import ResendEmailButton from '@/components/auth/resend-email-button';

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

  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const ride = usePickedRide(supabase);

  const validate = (): Errors => ({
    name: name.trim() ? undefined : 'Enter your full name.',
    email: validateEmail(email),
    password: validateNewPassword(password),
  });

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const cleanEmail = normalizeEmail(email);
    setLoading(true);

    try {
      const { data: authData, error: authError } = await supabase.auth.signUp({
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
      if (authData.user && authData.user.identities?.length === 0) {
        throw new Error('User already registered');
      }

      if (!authData.session) {
        setSentTo(cleanEmail);
        setLoading(false);
        return;
      }

      // Email confirmation is off: signed in already, so create the profile now.
      const { error: profileError } = await supabase.from('profiles').upsert(
        {
          id: authData.user!.id,
          email: cleanEmail,
          full_name: name.trim(),
          role: 'student',
          status: 'incomplete',
        },
        { onConflict: 'id' },
      );
      if (profileError) throw profileError;

      router.push('/onboarding/profile');
    } catch (err) {
      setError(friendlyAuthError(err, 'Sign up failed. Please try again.'));
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthShell
        panel="signup"
        ride={ride}
        eyebrow="Almost there"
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
          onClick={() => setSentTo('')}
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
      top={<Stepper current={1} captions />}
      title="Create your account"
      subtitle="Step 1 of 4 · About five minutes in all"
      footer={
        <>
          Already have an account?{' '}
          <Link href="/auth/login" className={linkClass}>
            Log in
          </Link>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}

      <GoogleAuthOption portal="student" disabled={loading} label="Continue with Google (fastest)" divider="or sign up with email" />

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
          placeholder="Your full name"
          required
        />

        <Field
          id="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((prev) => ({ ...prev, email: undefined }));
          }}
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
          label="Create password"
          password
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={errors.password}
          placeholder="Create a password"
          minLength={PASSWORD_MIN_LENGTH}
          aria-describedby="password-strength"
          required
        />
        <div id="password-strength"><PasswordStrength value={password} /></div>

        <SubmitButton loading={loading} loadingText="Creating account…">
          {ride ? 'Create account & confirm route' : 'Create account & pick route'}
        </SubmitButton>
      </form>
      <VisitBeacon step="signup" />
    </AuthShell>
  );
}
