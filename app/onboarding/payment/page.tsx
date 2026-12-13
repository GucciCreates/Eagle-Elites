'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Alert, Field, SubmitButton } from '@/components/auth/form-ui';
import OnboardingShell from '@/components/onboarding/onboarding-shell';
import { cardClass } from '@/components/onboarding/fields';
import Icon from '@/components/ui/icons';
import CopyButton from '@/components/onboarding/copy-button';
import FilePicker from '@/components/onboarding/file-picker';
import {
  DEFAULT_PAYMENT_SETTINGS,
  fetchPaymentSettings,
  type PaymentSettings,
} from '@/lib/settings/payment';
import { formatPkr, RESERVATION_FEE } from '@/lib/onboarding/pricing';
import { clearDraft, loadDraft, useSaveDraft } from '@/lib/onboarding/draft';
import { friendlyOnboardingError } from '@/lib/onboarding/errors';
import { uploadPath } from '@/lib/upload/compress';
import { whatsappLink } from '@/lib/brand';

type Profile = {
  full_name: string | null;
  status: string;
  amount_due: number | null;
  payment_reference: string | null;
  payment_transaction_id: string | null;
  payment_proof_url: string | null;
  waitlisted?: boolean;
  routes?: { name: string } | null;
  requested_route_id: string | null;
  wants_ac: boolean;
};

const METHODS = [
  {
    key: 'bank',
    label: 'Bank app',
    note: '',
    steps: [
      'Open your bank app and choose “Transfer to IBAN”.',
      'Paste the IBAN below and enter the exact amount.',
      'Put your reference code in the purpose / remarks field.',
    ],
  },
  {
    key: 'raast',
    label: 'Raast',
    note: 'instant & free',
    steps: [
      'In any bank app, choose Raast → “Pay to IBAN”.',
      'Paste the IBAN below. Raast transfers arrive instantly and are free.',
      'Add your reference code in the note.',
    ],
  },
  {
    key: 'easypaisa',
    label: 'Easypaisa',
    note: '',
    steps: [
      'Open Easypaisa → Send Money → Bank Transfer.',
      'Select the bank below and paste the IBAN / account number.',
      'Enter the exact amount and your reference code in the note.',
    ],
  },
  {
    key: 'jazzcash',
    label: 'JazzCash',
    note: '',
    steps: [
      'Open JazzCash → Money Transfer → Bank Account.',
      'Select the bank below and paste the IBAN / account number.',
      'Enter the exact amount and your reference code in the note.',
    ],
  },
];

/** Shortest transaction ID we accept. */
const MIN_TX = 4;

/** "PK31MEZN0098…" → "PK31 MEZN 0098 …", as banks print it. */
const spaced = (iban: string) => iban.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');

export default function OnboardingPayment() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<PaymentSettings>(
    DEFAULT_PAYMENT_SETTINGS,
  );
  const [method, setMethod] = useState('bank');
  const [transactionId, setTransactionId] = useState('');
  const [txError, setTxError] = useState<string>();
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useSaveDraft(
    userId ? `payment:${userId}` : null,
    { transactionId, method },
    Boolean(userId),
  );

  useEffect(() => {
    void fetchPaymentSettings(supabase).then(setSettings);
    const init = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.push('/auth/login');
        return;
      }
      const { data } = await supabase
        .from('profiles')
        .select(
          'full_name, status, amount_due, payment_reference, payment_transaction_id, payment_proof_url, waitlisted, requested_route_id, wants_ac, routes!profiles_requested_route_id_fkey(name)',
        )
        .eq('id', session.user.id)
        .maybeSingle();
      if (data && data.status !== 'payment_pending') {
        router.push(
          data.status === 'incomplete' || data.status === 'rejected'
            ? '/onboarding/profile'
            : data.status === 'active'
              ? '/dashboard'
              : '/onboarding/pending',
        );
        return;
      }
      const p = data as unknown as Profile | null;
      setProfile(p);
      const draft = loadDraft<{ transactionId: string; method: string }>(
        `payment:${session.user.id}`,
      );
      setTransactionId(draft?.transactionId ?? p?.payment_transaction_id ?? '');
      if (draft?.method) setMethod(draft.method);
      setUserId(session.user.id);
    };
    void init();
  }, [router, supabase]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const tx = transactionId.trim();
    if (tx.length < MIN_TX) {
      setTxError(
        'Enter the transaction ID from your bank receipt or SMS (at least 4 characters).',
      );
      return;
    }
    if (!proofFile && !profile?.payment_proof_url) {
      setError('Please add a screenshot or PDF of your payment receipt.');
      return;
    }
    if (!userId) return;
    setLoading(true);
    try {
      let proofPath = profile?.payment_proof_url ?? null;
      if (proofFile) {
        // Unique name per upload: the bucket allows inserts only, so this
        // also makes "replace" and resubmission work.
        const path = uploadPath(userId, 'payment-proof', proofFile);
        const { error: uploadError } = await supabase.storage
          .from('payment-proofs')
          .upload(path, proofFile, { contentType: proofFile.type });
        if (uploadError) throw uploadError;
        proofPath = path;
      }
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          payment_transaction_id: tx,
          payment_proof_url: proofPath,
          status: 'pending',
        })
        .eq('id', userId);
      if (updateError) throw updateError;
      clearDraft(`payment:${userId}`);
      router.push('/onboarding/pending');
    } catch (err) {
      setError(
        friendlyOnboardingError(
          err,
          'We couldn’t submit your payment. Please try again.',
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  const reference = profile?.payment_reference ?? '';
  const amount = profile?.amount_due ?? null;
  const rows: { label: string; value: string; copy?: string; mono?: boolean }[] = [
    ...(amount != null ? [{ label: 'Amount', value: formatPkr(amount), copy: String(amount), mono: true }] : []),
    { label: 'Bank', value: settings.bank_name },
    { label: 'Account title', value: settings.account_title },
    ...(settings.account_number ? [{ label: 'Account number', value: settings.account_number, mono: true }] : []),
    { label: 'IBAN', value: spaced(settings.iban), mono: true },
    ...(reference ? [{ label: 'Remarks / reference', value: reference, mono: true }] : []),
  ];
  const steps = METHODS.find((m) => m.key === method)?.steps ?? [];

  return (
    <OnboardingShell
      current={3}
      name={profile?.full_name}
      title="Bank transfer & receipt upload"
      subtitle="Send your first payment by bank, Raast or mobile wallet, then upload the receipt to hold your seat."
    >
      {!profile ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-96 animate-pulse rounded-2xl bg-zinc-900" />
          <div className="h-72 animate-pulse rounded-2xl bg-zinc-900" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          <section aria-labelledby="due-title" className={cardClass}>
            <div className="rounded-xl border border-white/10 border-t-[3px] border-t-yellow-400 bg-[#121821] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <div>
                  <h2 id="due-title" className="text-[14.5px] font-medium text-zinc-300">First payment due</h2>
                  <p className="ee-mono mt-0.5 text-[1.75rem] font-bold leading-tight text-white">{formatPkr(amount)}</p>
                </div>
                {reference && (
                  <div className="flex items-center gap-3 rounded-full border border-yellow-400/40 bg-yellow-400/[0.07] py-1 pl-4 pr-1.5">
                    <p className="leading-tight">
                      <span className="sr-only">Your reference code: </span>
                      <span className="ee-mono text-[15.5px] font-semibold tracking-wide text-yellow-100">{reference}</span>
                    </p>
                    <CopyButton value={reference} label="reference code" round />
                  </div>
                )}
              </div>
              <p className="mt-3 text-[14px] leading-5 text-zinc-400">
                {profile.routes?.name ? `${profile.routes.name}${profile.wants_ac ? ' · AC' : ''} · ` : ''}
                first month + {formatPkr(RESERVATION_FEE)} seat reservation
              </p>
              {amount == null && (
                <p className="mt-2 text-sm text-amber-200">
                  No route selected yet.{' '}
                  <Link href="/onboarding/profile" className="underline">Choose your route</Link> to see the exact amount.
                </p>
              )}
            </div>

            <div role="tablist" aria-label="How you’re paying" className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-[#1a212b] p-1 sm:grid-cols-4">
              {METHODS.map((m) => (
                <button
                  key={m.key}
                  id={`method-${m.key}`}
                  type="button"
                  role="tab"
                  aria-selected={method === m.key}
                  aria-controls="method-steps"
                  onClick={() => setMethod(m.key)}
                  className={`min-h-12 rounded-lg px-2 text-[14.5px] font-semibold leading-[1.15] transition ${method === m.key ? 'bg-yellow-400 text-[#15110a]' : 'text-zinc-300 hover:text-white'}`}
                >
                  {m.label}
                  {m.note && <span className="block text-[12px] font-normal">{m.note}</span>}
                </button>
              ))}
            </div>
            <div id="method-steps" role="tabpanel" aria-labelledby={`method-${method}`} className="mt-4">
              <ol className="space-y-2">
                {steps.map((step, index) => (
                  <li key={step} className="flex gap-2.5 text-[15px] leading-6 text-zinc-200">
                    <span aria-hidden="true" className="font-semibold text-yellow-300">{index + 1}.</span>
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            <ul aria-label="Where to send it" className="mt-5 divide-y divide-white/8 rounded-xl border border-white/10 bg-[#0b1018]">
              {rows.map((row) => (
                <li key={row.label} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 sm:grid sm:flex-1 sm:grid-cols-[8.5rem_1fr] sm:items-baseline sm:gap-3">
                    <p className="text-[13.5px] text-zinc-400 sm:text-[14.5px]">{row.label}</p>
                    <p className={`text-[15px] text-white ${row.mono ? 'ee-mono' : 'font-medium'}`}>{row.value}</p>
                  </div>
                  <CopyButton value={row.copy ?? row.value} label={row.label} />
                </li>
              ))}
            </ul>
            {reference && (
              <p className="mt-4 text-[14px] leading-5 text-zinc-400">
                Write <span className="ee-mono font-semibold text-yellow-200">{reference}</span> in the transfer’s remarks so we can match your payment fast.
              </p>
            )}
          </section>

          <form onSubmit={handleSubmit} noValidate aria-labelledby="confirm-title" className={`${cardClass} space-y-5 lg:sticky lg:top-6`}>
            <div>
              <h2 id="confirm-title" className="text-xl font-bold tracking-tight">Confirm your transfer</h2>
              <p className="mt-1.5 text-[15px] leading-6 text-zinc-400">Enter the bank’s transaction ID and add a screenshot or PDF of the receipt.</p>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <Field
              id="transactionId"
              label="Transaction ID"
              value={transactionId}
              autoComplete="off"
              onChange={(e) => {
                setTransactionId(e.target.value);
                setTxError(undefined);
              }}
              error={txError}
              valid={transactionId.trim().length >= MIN_TX}
              placeholder="e.g. 0123456789"
              hint="On the receipt or bank SMS. Not your reference code."
            />
            <FilePicker
              label="Payment receipt"
              file={proofFile}
              onChange={setProofFile}
              onError={setError}
              existingLabel={profile.payment_proof_url ? 'already uploaded' : null}
              hint="Large photos are made smaller automatically."
            />
            <SubmitButton loading={loading} loadingText="Submitting…">Submit payment proof</SubmitButton>
            <p className="text-center text-[15px] text-zinc-300">
              <Icon name="whatsapp" size={19} className="mr-1.5 inline text-emerald-400" />
              Need help paying?{' '}
              <a
                href={whatsappLink(`Hi Eagle Elites, I need help with my first payment${reference ? ` (ref ${reference})` : ''}.`)}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-emerald-300 underline-offset-4 hover:underline"
              >
                WhatsApp the office
              </a>
            </p>
            <div className="border-t border-zinc-800 pt-4 text-center text-[13.5px] leading-5 text-zinc-400">
              <p>
                Only pay <span className="text-zinc-200">{settings.account_title}</span>, never a personal number. Your receipt is private to our admin team.
              </p>
              <Link href="/onboarding/profile" className="mt-2 inline-block py-1 text-zinc-200 underline underline-offset-4 hover:text-white">
                Change route or details
              </Link>
            </div>
          </form>
        </div>
      )}
    </OnboardingShell>
  );
}
