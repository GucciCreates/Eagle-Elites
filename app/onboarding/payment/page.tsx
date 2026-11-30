'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import AuthShell from '@/components/auth/auth-shell';
import { Alert, Field, SubmitButton } from '@/components/auth/form-ui';
import Stepper from '@/components/onboarding/stepper';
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
import { WHATSAPP_GENERAL } from '@/lib/brand';

type Profile = {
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
    steps: [
      'Open your bank app and choose “Transfer to IBAN”.',
      'Paste the IBAN below and enter the exact amount.',
      'Put your reference code in the purpose / remarks field.',
    ],
  },
  {
    key: 'raast',
    label: 'Raast',
    steps: [
      'In any bank app, choose Raast → “Pay to IBAN”.',
      'Paste the IBAN below. Raast transfers arrive instantly and are free.',
      'Add your reference code in the note.',
    ],
  },
  {
    key: 'easypaisa',
    label: 'Easypaisa',
    steps: [
      'Open Easypaisa → Send Money → Bank Transfer.',
      'Select the bank below and paste the IBAN / account number.',
      'Enter the exact amount and your reference code in the note.',
    ],
  },
  {
    key: 'jazzcash',
    label: 'JazzCash',
    steps: [
      'Open JazzCash → Money Transfer → Bank Account.',
      'Select the bank below and paste the IBAN / account number.',
      'Enter the exact amount and your reference code in the note.',
    ],
  },
];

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
          'status, amount_due, payment_reference, payment_transaction_id, payment_proof_url, waitlisted, requested_route_id, wants_ac, routes!profiles_requested_route_id_fkey(name)',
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
    if (tx.length < 4) {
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
  const rows = [
    { label: 'Bank', value: settings.bank_name, copy: false },
    { label: 'Account title', value: settings.account_title, copy: true },
    ...(settings.account_number
      ? [{ label: 'Account no.', value: settings.account_number, copy: true }]
      : []),
    { label: 'IBAN', value: settings.iban, copy: true },
  ];
  const steps = METHODS.find((m) => m.key === method)?.steps ?? [];

  return (
    <AuthShell
      wide
      title="Pay and upload your receipt"
      subtitle="Transfer the exact amount with your reference code, then upload the receipt."
      top={<Stepper current={3} />}
    >
      {error && <Alert tone="error">{error}</Alert>}

      {!profile ? (
        <div className="h-48 animate-pulse rounded-2xl bg-zinc-900" />
      ) : (
        <div className="space-y-6">
          <section className="rounded-2xl border border-yellow-400/30 bg-yellow-400/5 p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[13px] text-zinc-300">Amount to send</p>
                <p className="mt-1 text-3xl font-black text-yellow-300">
                  {formatPkr(amount)}
                </p>
              </div>
              {amount != null && (
                <CopyButton value={String(amount)} label="amount" />
              )}
            </div>
            <p className="mt-1 text-[13px] text-zinc-300">
              {profile.routes?.name
                ? `${profile.routes.name}${profile.wants_ac ? ' · AC' : ''} · `
                : ''}
              first month + {formatPkr(RESERVATION_FEE)} seat reservation
            </p>
            {amount == null && (
              <p className="mt-2 text-xs text-amber-200">
                No route selected yet.{' '}
                <Link href="/onboarding/profile" className="underline">
                  Choose your route
                </Link>{' '}
                to see the exact amount.
              </p>
            )}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-black/30 px-3 py-2.5">
              <div>
                <p className="text-[13px] text-zinc-300">Your reference code</p>
                <p className="font-mono text-lg font-bold tracking-wider text-white">
                  {reference}
                </p>
              </div>
              {reference && (
                <CopyButton value={reference} label="reference code" />
              )}
            </div>
            <p className="mt-2 text-[13px] text-zinc-300">
              Write this code in the transfer note or remarks so we can match
              your payment fast.
            </p>
          </section>

          <section>
            <p className="mb-2 text-[15px] font-semibold text-white">Send it to</p>
            <dl className="divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-950/60">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <dt className="text-[13px] text-zinc-400">{row.label}</dt>
                    <dd className={`text-[15px] text-white ${row.label === 'IBAN' || row.label === 'Account no.' ? 'ee-mono break-all' : 'font-medium'}`}>
                      {row.value}
                    </dd>
                  </div>
                  {row.copy && (
                    <CopyButton value={row.value} label={row.label} />
                  )}
                </div>
              ))}
            </dl>
          </section>

          <section>
            <p className="mb-2 text-[15px] font-semibold text-white">How to pay</p>
            <div className="mb-3 flex flex-wrap gap-1.5" role="tablist">
              {METHODS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  role="tab"
                  aria-selected={method === m.key}
                  onClick={() => setMethod(m.key)}
                  className={`min-h-10 rounded-lg px-3.5 text-sm ${method === m.key ? 'bg-yellow-400 font-semibold text-black' : 'border border-zinc-800 bg-zinc-900 text-zinc-200'}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <ol className="list-decimal space-y-1.5 pl-5 text-[15px] leading-6 text-zinc-200">
              {steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </section>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-5 border-t border-zinc-800 pt-5"
          >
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
              placeholder="e.g. 0123456789"
              hint="The bank's ID for your transfer, printed on the receipt or SMS. Not your reference code."
            />
            <FilePicker
              label="Payment receipt"
              file={proofFile}
              onChange={setProofFile}
              onError={setError}
              existingLabel={
                profile.payment_proof_url ? 'already uploaded' : null
              }
              hint="Screenshot or PDF. Large photos are compressed automatically."
            />
            <SubmitButton loading={loading} loadingText="Submitting…">
              Submit for review
            </SubmitButton>
            <p className="text-center text-[13px] leading-5 text-zinc-400">
              We only take payments to{' '}
              <span className="text-zinc-200">{settings.account_title}</span>,
              never to a personal number. Your receipt is private to our admin
              team.
            </p>
            <div className="flex flex-wrap justify-between gap-2 text-[13px]">
              <Link
                href="/onboarding/profile"
                className="text-zinc-300 hover:text-white"
              >
                Change route or details
              </Link>
              <a
                href={WHATSAPP_GENERAL}
                target="_blank"
                rel="noreferrer"
                className="text-yellow-200 hover:text-yellow-100"
              >
                Questions? WhatsApp us
              </a>
            </div>
          </form>
        </div>
      )}
    </AuthShell>
  );
}
