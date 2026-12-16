'use client';

import { everyWhileVisible } from '@/lib/visible-interval';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getPostLoginPath } from '@/lib/auth/post-login-path';
import { createClient } from '@/lib/supabase/client';
import OnboardingShell from '@/components/onboarding/onboarding-shell';
import Icon from '@/components/ui/icons';
import { EXPECTED_REVIEW_HOURS, formatPkr } from '@/lib/onboarding/pricing';
import { findRejectionReason } from '@/lib/onboarding/rejection-reasons';
import { whatsappLink } from '@/lib/brand';
import { formatTime12 } from '@/lib/time-options';

type Profile = {
  status: string;
  applied_at: string | null;
  rejected_reason: string | null;
  rejection_code: string | null;
  payment_reference: string | null;
  amount_due: number | null;
  waitlisted: boolean | null;
  full_name: string | null;
  institution: string | null;
  pickup_area: string | null;
  preferred_morning: string | null;
  preferred_evening: string | null;
  wants_ac: boolean | null;
  cnic_last4: string | null;
  phone: string | null;
  whatsapp_opt_in: boolean | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  payment_transaction_id: string | null;
  routes?: { name: string } | null;
};

function parseDbTime(iso: string) {
  // DB timestamps without a zone are UTC.
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

/** "Dec 13, 1:05 PM PKT" */
function formatWhen(iso: string | null) {
  if (!iso) return '';
  const when = parseDbTime(iso).toLocaleString('en-US', {
    timeZone: 'Asia/Karachi',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${when} PKT`;
}

const joined = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

export default function OnboardingPending() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [overdue, setOverdue] = useState(false);
  const [showSent, setShowSent] = useState(false);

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
        .select('*, routes!profiles_requested_route_id_fkey(name)')
        .eq('id', session.user.id)
        .maybeSingle();
      if (!data) return;
      const next = getPostLoginPath(data.status);
      if (next !== '/onboarding/pending') {
        router.push(next);
        return;
      }
      setProfile(data as unknown as Profile);
      if (data.applied_at) {
        const hours =
          (Date.now() - parseDbTime(data.applied_at).getTime()) / 36e5;
        setOverdue(hours > EXPECTED_REVIEW_HOURS);
      }
    };
    void check();
    return everyWhileVisible(() => void check(), 30_000);
  }, [router, supabase]);

  const card = 'mx-auto w-full max-w-[38rem] overflow-hidden rounded-2xl border border-white/10 border-t-[3px] bg-[#0d1219] px-4 py-8 sm:px-7 sm:py-9';

  if (!profile) {
    return (
      <OnboardingShell current={4}>
        <div className={`${card} border-t-yellow-400`}>
          <h1 className="text-center text-2xl font-bold">Checking your application…</h1>
          <div className="mt-6 h-56 animate-pulse rounded-2xl bg-zinc-900" />
        </div>
      </OnboardingShell>
    );
  }

  if (profile.status === 'rejected') {
    const reason = findRejectionReason(profile.rejection_code);
    return (
      <OnboardingShell current={4} name={profile.full_name}>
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

  const done = 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300';
  const steps = [
    { label: 'Account created', detail: '', badge: 'Completed' },
    { label: 'Route & guardian details submitted', detail: joined(profile.institution, profile.pickup_area), badge: 'Completed' },
    {
      label: 'Payment receipt uploaded',
      detail: joined(profile.amount_due != null && formatPkr(profile.amount_due), profile.payment_reference && `Ref ${profile.payment_reference}`, formatWhen(profile.applied_at)),
      badge: 'Received',
    },
  ];
  const sent: [string, string][] = [
    ['Campus', profile.institution ?? ''],
    ['Route', profile.routes?.name ?? ''],
    ['Pickup area', profile.pickup_area ?? ''],
    ['Times', joined(profile.preferred_morning && `${formatTime12(profile.preferred_morning)} pickup`, profile.preferred_evening && `${formatTime12(profile.preferred_evening)} return`)],
    ['Vehicle', profile.wants_ac ? 'AC' : 'Standard'],
    ['ID number', profile.cnic_last4 ?? ''],
    ['Mobile', profile.phone ?? ''],
    ['Guardian', joined(profile.guardian_name, profile.guardian_phone)],
    ['Transaction ID', profile.payment_transaction_id ?? ''],
  ];

  return (
    <OnboardingShell current={4} name={profile.full_name}>
      <div className={`${card} border-t-yellow-400 bg-[radial-gradient(circle_at_50%_0,rgba(232,187,64,0.2),transparent_19rem)]`}>
        <span aria-hidden="true" className="mx-auto grid h-[4.5rem] w-[4.5rem] place-items-center rounded-full border-2 border-yellow-400 bg-yellow-400/10 text-yellow-300 shadow-[0_0_0_9px_rgba(232,187,64,0.08),0_0_50px_rgba(232,187,64,0.35)]">
          <svg viewBox="0 0 32 32" width="38" height="38" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M25 13.5V7.6L15 4 5 7.6v7.2c0 5.6 3.8 9.9 8.6 12" />
            <circle cx="22" cy="22.5" r="5.8" />
            <path d="M22 19.6v3.1l2 1.2" />
          </svg>
        </span>
        <p className="mx-auto mt-6 flex w-fit items-center gap-2 rounded-full border border-yellow-400/40 bg-yellow-400/10 px-3.5 py-1 text-[14px] font-medium text-yellow-200">
          <span aria-hidden="true" className="ee-pulse h-2 w-2 rounded-full bg-yellow-400" /> Auto-checking every 30s
        </p>
        <h1 className="mt-3 text-balance text-center text-[1.6rem] font-bold leading-tight tracking-tight sm:text-[1.85rem]">We’re verifying your payment</h1>
        <p className="mx-auto mt-2 max-w-md text-balance text-center text-[15.5px] leading-6 text-zinc-400">
          Usually confirmed within {EXPECTED_REVIEW_HOURS} business hours (Mon–Sat).{' '}
          {profile.whatsapp_opt_in === false ? 'You can close this page and check back any time.' : 'You’ll get a WhatsApp message as soon as your seat is confirmed.'}
        </p>

        <ol className="mt-7 rounded-xl border border-white/10 bg-[#10161f] px-4 py-5 sm:px-5">
          {steps.map((step) => (
            <li key={step.label} className="relative flex gap-3.5 pb-6">
              <span aria-hidden="true" className="absolute bottom-0 left-[0.8rem] top-7 w-px bg-emerald-400/35" />
              <span aria-hidden="true" className="grid h-[1.65rem] w-[1.65rem] shrink-0 place-items-center rounded-full bg-emerald-400 text-[#06210f]"><Icon name="check" size={15} strokeWidth={2.6} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[15.5px] pt-0.5 font-semibold leading-[1.4] text-white">{step.label}</p>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[13px] font-medium ${done}`}>{step.badge}</span>
                </div>
                {step.detail && <p className="ee-mono mt-0.5 text-[13.5px] leading-5 text-zinc-400">{step.detail}</p>}
              </div>
            </li>
          ))}
          <li aria-current="step" className="relative flex gap-3.5">
            <span aria-hidden="true" className="grid h-[1.65rem] w-[1.65rem] shrink-0 place-items-center rounded-full border-2 border-yellow-400 bg-yellow-400/15">
              <span className="ee-pulse h-2.5 w-2.5 rounded-full bg-yellow-400" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15.5px] pt-0.5 font-semibold leading-[1.4] text-white">Office verification in progress</p>
                <span className="shrink-0 rounded-full border border-yellow-400/40 bg-yellow-400/10 px-2.5 py-0.5 text-[13px] font-medium text-yellow-200">{profile.waitlisted ? 'Waitlisted' : 'Pending approval'}</span>
              </div>
              <p className="mt-0.5 text-[14px] leading-5 text-yellow-200">{profile.waitlisted ? 'Your route is full, so you’re on the waitlist' : 'Your van and driver come next'}</p>
            </div>
          </li>
        </ol>

        {profile.waitlisted && (
          <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-[14.5px] leading-6 text-amber-100">
            We’ll confirm a seat or offer another route. Your payment is refundable if we can’t seat you.
          </p>
        )}
        {overdue && (
          <p className="mt-4 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-[14.5px] leading-6 text-zinc-200">
            Taking longer than usual? Message us on WhatsApp with your reference code and we’ll check right away.
          </p>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <a
            href={whatsappLink(`Hi Eagles Elite, I submitted my application (ref ${profile.payment_reference ?? ''}).`)}
            target="_blank"
            rel="noreferrer"
            className="ee-btn border-emerald-400/60 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
          >
            <Icon name="whatsapp" size={20} /> WhatsApp the office
          </a>
          <button type="button" aria-expanded={showSent} aria-controls="sent-details" onClick={() => setShowSent((value) => !value)} className="ee-btn ee-btn-secondary">
            {showSent ? 'Hide my details' : 'Check my details'}
          </button>
        </div>

        {showSent && (
          <div id="sent-details" className="ee-enter mt-3 rounded-xl border border-white/10 bg-[#0b1018] p-4">
            <dl className="space-y-2 text-[14.5px] leading-6">
              {sent.filter(([, value]) => value).map(([label, value]) => (
                <div key={label} className="grid grid-cols-[7.5rem_1fr] gap-3">
                  <dt className="text-zinc-400">{label}</dt>
                  <dd className="min-w-0 break-words text-white">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 border-t border-zinc-800 pt-3 text-[14.5px] leading-6 text-zinc-300">
              Your application is locked while we check it.{' '}
              <a
                href={whatsappLink(`Hi Eagles Elite, I need to change a detail on my application (ref ${profile.payment_reference ?? ''}): `)}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-yellow-200 underline-offset-4 hover:underline"
              >
                Ask us to change something
              </a>
            </p>
          </div>
        )}

        <p className="mt-5 flex gap-3 rounded-xl bg-white/[0.04] px-4 py-3 text-[14.5px] leading-6 text-zinc-300">
          <span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-yellow-400/70 text-[12px] font-bold text-yellow-300">i</span>
          <span><strong className="font-semibold text-white">What happens next:</strong> your dashboard opens with live van tracking, your driver’s phone number and your weekly schedule.</span>
        </p>
      </div>
    </OnboardingShell>
  );
}
