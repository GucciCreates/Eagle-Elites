'use client';

import { everyWhileVisible } from '@/lib/visible-interval';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getPostLoginPath } from '@/lib/auth/post-login-path';
import { createClient } from '@/lib/supabase/client';
import OnboardingShell from '@/components/onboarding/onboarding-shell';
import Icon from '@/components/ui/icons';
import { findRejectionReason } from '@/lib/onboarding/rejection-reasons';
import { whatsappLink } from '@/lib/brand';

type Profile = {
  status: string;
  rejected_reason: string | null;
  rejection_code: string | null;
  payment_reference: string | null;
  full_name: string | null;
};

/** What to fix after the office turned an application down. Everyone else belongs in their dashboard. */
export default function OnboardingPending() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState('');

  const check = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      router.push('/auth/login');
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('status, rejected_reason, rejection_code, payment_reference, full_name')
      .eq('id', session.user.id)
      .maybeSingle();
    if (error || !data) {
      setLoadError('Could not load your application right now. Please check your connection and try again.');
      return;
    }
    setLoadError('');
    const next = getPostLoginPath(data.status);
    if (next !== '/onboarding/pending') {
      router.push(next);
      return;
    }
    setProfile(data as Profile);
  };

  useEffect(() => {
    const first = window.setTimeout(() => void check(), 0);
    const stop = everyWhileVisible(() => void check(), 30_000);
    return () => {
      window.clearTimeout(first);
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount and poll every 30s
  }, [router, supabase]);

  const card = 'sm:rounded-2xl sm:border sm:border-[var(--p-line)] sm:bg-[var(--p-card)] sm:p-7';

  if (loadError && !profile) {
    return (
      <OnboardingShell current={2} narrow>
        <div className={card}>
          <h1 className="text-[1.95rem] font-bold leading-[1.08] tracking-[-0.04em]">Could not check your application</h1>
          <p className="mt-2 text-sm text-zinc-400">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoadError('');
              void check();
            }}
            className="ee-btn ee-btn-secondary mt-5"
          >
            Try again
          </button>
        </div>
      </OnboardingShell>
    );
  }

  if (!profile) {
    return (
      <OnboardingShell current={2} narrow>
        <div className={card}>
          <h1 className="text-[1.95rem] font-bold leading-[1.08] tracking-[-0.04em]">Checking your application…</h1>
          <div className="ee-sk-fill mt-6 h-56 rounded-2xl" />
        </div>
      </OnboardingShell>
    );
  }

  const reason = findRejectionReason(profile.rejection_code);
  return (
    <OnboardingShell current={2} name={profile.full_name} narrow>
      <div className={card}>
        <h1 className="text-balance text-[1.95rem] font-bold leading-[1.08] tracking-[-0.04em] sm:text-[2.2rem]">Your application needs a fix</h1>
        <p className="mt-1.5 text-base leading-6 text-zinc-400">Nothing is lost. Update the details below and resubmit.</p>
        <div className="mt-6 rounded-xl border border-red-500/20 bg-red-500/[0.07] p-4 text-[15px] leading-6 text-red-100">
          <p className="font-semibold text-red-200">{reason?.label ?? 'Reason'}</p>
          <p className="mt-1">{profile.rejected_reason || reason?.message || 'Please contact us for details.'}</p>
          {reason?.fix && <p className="mt-2 text-red-100/85">What to do: {reason.fix}</p>}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Link href="/onboarding/profile" className="ee-btn ee-btn-primary">
            Fix and resubmit <Icon name="arrow-right" size={17} />
          </Link>
          <a href={whatsappLink(`Hi Eagles Elite, my application needs a fix (ref ${profile.payment_reference ?? ''}).`)} target="_blank" rel="noreferrer" className="ee-btn ee-btn-secondary">
            <Icon name="whatsapp" size={19} /> Ask on WhatsApp
          </a>
        </div>
      </div>
    </OnboardingShell>
  );
}
