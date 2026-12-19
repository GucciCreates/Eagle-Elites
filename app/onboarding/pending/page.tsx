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

  useEffect(() => {
    const check = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.push('/auth/login');
        return;
      }
      const { data } = await supabase
        .from('profiles')
        .select('status, rejected_reason, rejection_code, payment_reference, full_name')
        .eq('id', session.user.id)
        .maybeSingle();
      if (!data) return;
      const next = getPostLoginPath(data.status);
      if (next !== '/onboarding/pending') {
        router.push(next);
        return;
      }
      setProfile(data as Profile);
    };
    void check();
    return everyWhileVisible(() => void check(), 30_000);
  }, [router, supabase]);

  const card = 'mx-auto w-full max-w-[38rem] overflow-hidden rounded-2xl border border-white/10 border-t-[3px] bg-[#0d1219] px-4 py-8 sm:px-7 sm:py-9';

  if (!profile) {
    return (
      <OnboardingShell current={2}>
        <div className={`${card} border-t-yellow-400`}>
          <h1 className="text-center text-2xl font-bold">Checking your application…</h1>
          <div className="mt-6 h-56 animate-pulse rounded-2xl bg-zinc-900" />
        </div>
      </OnboardingShell>
    );
  }

  const reason = findRejectionReason(profile.rejection_code);
  return (
    <OnboardingShell current={2} name={profile.full_name}>
      <div className={`${card} border-t-red-400`}>
        <span aria-hidden="true" className="mx-auto grid h-16 w-16 place-items-center rounded-full border-2 border-red-400/70 bg-red-500/10 text-red-300">
          <Icon name="alert" size={30} />
        </span>
        <h1 className="mt-5 text-balance text-center text-[1.6rem] font-bold leading-tight tracking-tight sm:text-[1.85rem]">Your application needs a fix</h1>
        <p className="mt-2 text-center text-[15.5px] leading-6 text-zinc-400">Nothing is lost. Update the details below and resubmit.</p>
        <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-[15px] leading-6 text-red-100">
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
