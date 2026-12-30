import { useEffect } from 'react';
import AuthShell from '@/components/auth/auth-shell';
import { createClient } from '@/lib/supabase/client';
import Link, { openWebsite } from './next';
import { LOGIN } from './paths';

/** A driver or someone from the office logged in: their pages are on the website. */
export default function NotAStudent() {
  useEffect(() => {
    // Only here: they stay logged in on the website.
    void createClient().auth.signOut({ scope: 'local' });
  }, []);
  return (
    <AuthShell panel="login" title="This app is for students" subtitle="Drivers and the office use the website for now.">
      <button type="button" className="ee-btn ee-btn-primary w-full" onClick={() => openWebsite()}>Open the website</button>
      <Link href={LOGIN} className="ee-btn ee-btn-secondary mt-3 w-full">Back to log in</Link>
    </AuthShell>
  );
}
