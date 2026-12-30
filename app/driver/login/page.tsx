'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthShell from '@/components/auth/auth-shell';
import RoleLinks from '@/components/auth/role-links';
import GoogleAuthOption from '@/components/auth/google-auth-option';
import { Alert, Field, SubmitButton, linkClass } from '@/components/auth/form-ui';
import { friendlyAuthError, normalizeEmail, takeAuthNotice, validateEmail } from '@/lib/auth/form';
import { carryEmail } from '@/lib/auth/this-browser';
import { useSkipLogin } from '@/lib/auth/use-skip-login';
import { createClient } from '@/lib/supabase/client';

export default function DriverLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  useSkipLogin(supabase, 'driver');

  useEffect(() => {
    const notice = takeAuthNotice();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (notice) setError(notice.text);
  }, []);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    if (validateEmail(email) || !password) {
      setError(validateEmail(email) ?? 'Enter your password.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
      if (authError) throw authError;
      const { data: driver, error: driverError } = await supabase.from('drivers').select('id').eq('id', data.user.id).eq('active', true).maybeSingle();
      if (driverError || !driver) {
        await supabase.auth.signOut();
        throw new Error('This login is not active as a driver account. Contact the transport administrator.');
      }
      router.push('/driver/dashboard');
    } catch (reason) {
      setError(friendlyAuthError(reason, 'Login failed. Please try again.'));
      setLoading(false);
    }
  };

  return <AuthShell panel="driver" title="Driver log in" subtitle="View your assigned trips and record who boarded." filled={[!validateEmail(email), Boolean(password)]} footer={<RoleLinks current="driver" />}>
    {error && <Alert tone="error">{error}</Alert>}
    <GoogleAuthOption portal="driver" disabled={loading} />
    <form onSubmit={handleLogin} noValidate className="space-y-4">
      <Field id="email" label="Driver email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="driver@example.com" required />
      <Field id="password" label="Password" password autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" required labelAction={<Link href="/driver/reset-password" onClick={() => carryEmail(normalizeEmail(email))} className={`text-sm ${linkClass}`}>Forgot password?</Link>} />
      <SubmitButton loading={loading} loadingText="Logging in…">Log in</SubmitButton>
    </form>
  </AuthShell>;
}
