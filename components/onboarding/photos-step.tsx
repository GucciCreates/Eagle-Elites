'use client';

import './photos.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import BoardingPass from '@/components/onboarding/boarding-pass';
import OnboardingShell from '@/components/onboarding/onboarding-shell';
import Icon from '@/components/ui/icons';
import { PrimaryButton } from '@/components/onboarding/photo-ui';
import { relationPossessive } from '@/lib/cnic';
import { whatsappLink } from '@/lib/brand';
import { bucketForKind, documentLabel, photosIn, REQUIRED_KINDS, type DocumentKind, type StudentDocument } from '@/lib/onboarding/documents';
import PassportCropper from '@/components/onboarding/passport-cropper';
import AlertsCard from '@/components/student/alerts';
import { looksOffline } from '@/lib/offline';
import { friendlyOnboardingError } from '@/lib/onboarding/errors';
import { EXPECTED_REVIEW_HOURS, formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';
import { compressImage, uploadPath, validateUpload } from '@/lib/upload/compress';
import { everyWhileVisible } from '@/lib/visible-interval';

export type JoinProfile = {
  id: string;
  full_name: string;
  status?: string | null;
  institution?: string | null;
  pickup_area?: string | null;
  guardian_relation?: string | null;
  payment_reference?: string | null;
  waitlisted?: boolean | null;
  fee_start_date?: string | null;
  route_id?: string | null;
  pickup_point_id?: string | null;
};

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;
const COLUMNS = 'id, kind, path, status, reason';

/**
 * Step 3 of joining: their boarding pass (grey until the office
 * says yes, then gold) and one card per CNIC photo. Each photo is saved the
 * moment it's picked, so they can stop half-way and come back.
 */
export default function PhotosStep({ supabase, profile, routeName, onStatus, onOpen, say }: {
  supabase: SupabaseClient;
  profile: JoinProfile;
  routeName: string | null;
  /** The application moved on (photos all in, one sent back, approved, turned down). */
  onStatus: (status: string, startDate?: string | null) => void;
  /** Approved: goes on to their own page. */
  onOpen: () => void;
  say: Say;
}) {
  const [docs, setDocs] = useState<StudentDocument[] | null>(null);
  const status = profile.status ?? 'payment_pending';
  const approved = status === 'active';

  const load = useCallback(async () => {
    const [{ data }, { data: me }] = await Promise.all([
      supabase.from('student_documents').select(COLUMNS).eq('student_id', profile.id),
      supabase.from('profiles').select('status, fee_start_date').eq('id', profile.id).maybeSingle(),
    ]);
    if (data) setDocs(data as StudentDocument[]);
    if (me && me.status !== status) onStatus(me.status as string, me.fee_start_date as string | null);
  }, [onStatus, profile.id, status, supabase]);

  useEffect(() => {
    if (approved) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the photos when the page opens
    void load();
    return everyWhileVisible(() => void load(), 30_000);
  }, [approved, load]);

  const done = photosIn(docs ?? []);
  const sentBack = (docs ?? []).filter((doc) => doc.status === 'rejected');
  const checking = status === 'pending';
  const relation = relationPossessive(profile.guardian_relation);
  const tile = (kind: DocumentKind) => (
    <PhotoTile
      key={kind}
      supabase={supabase}
      studentId={profile.id}
      kind={kind}
      label={documentLabel(kind, profile.guardian_relation)}
      short={kind === 'photo' ? 'Add photo' : kind === 'uni_card' ? 'Add photo' : kind.endsWith('front') ? 'Front' : 'Back'}
      doc={docs?.find((doc) => doc.kind === kind) ?? null}
      loading={docs === null}
      onSaved={(doc, next) => {
        setDocs((list) => [...(list ?? []).filter((item) => item.kind !== kind), doc]);
        if (next && next !== status) {
          onStatus(next);
          if (next === 'pending') say('ok', 'All photos are in. The office is checking them.');
        } else say('ok', 'Photo saved');
      }}
      say={say}
    />
  );

  const adding = !approved && !checking && sentBack.length === 0;

  return (
    <OnboardingShell
      current={approved ? 5 : 3}
      part={done / REQUIRED_KINDS.length}
      name={profile.full_name}
      narrow
      stepLinks={!approved && !checking ? { 2: '/onboarding/profile' } : undefined}
      title={approved ? 'You’re in!' : adding ? 'Add your CNIC photos' : 'Your CNIC photos'}
      subtitle={
        approved
          ? 'The office checked everything and approved you.'
          : adding
            ? (
                <>
                  Each photo is saved right away, so you can stop and come back.{' '}
                  <Link href="/onboarding/profile" className="font-semibold text-[var(--p-river)] underline decoration-[var(--p-river)]/40 underline-offset-4 hover:text-[var(--p-ink)]">
                    Edit route or details
                  </Link>
                </>
              )
            : undefined
      }
    >
      <div className="st-app grid grid-cols-[minmax(0,1fr)] gap-4 !bg-transparent" data-student-theme="light">
        <BoardingPass profile={profile} routeName={routeName} photos={done} />

        {adding && docs !== null && done < REQUIRED_KINDS.length && (
          <div
            aria-label={`Photo upload progress: ${done} of ${REQUIRED_KINDS.length} added`}
            className="ee-frost sticky top-2 z-20 flex items-center gap-3 rounded-2xl border border-[var(--st-line)] px-4 py-2.5 shadow-[var(--e-1)]"
          >
            <span className="text-[13.5px] font-semibold tabular-nums text-[var(--p-ink)]">
              {done} of {REQUIRED_KINDS.length} photos added
            </span>
            <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--st-raised)]">
              <div
                className="h-full rounded-full bg-[var(--st-good)] transition-[width] duration-300 ease-[var(--ease)]"
                style={{ width: `${Math.round((done / REQUIRED_KINDS.length) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {approved ? (
          <PrimaryButton className="st-rise-2" onClick={onOpen}>Continue</PrimaryButton>
        ) : (
          <>
            {sentBack.length > 0 ? (
              <section role="status" className="st-card st-rise-2 !border-red-300/30 p-4">
                <h2 className="text-[17px] font-bold">{sentBack.length === 1 ? 'One photo needs another try' : `${sentBack.length} photos need another try`}</h2>
                <p className="mt-1 text-[14.5px] leading-6 text-zinc-300">Only the ones marked red. Your place is kept.</p>
              </section>
            ) : checking ? (
              <>
                <section role="status" className="st-card st-rise-2 p-4 sm:p-5">
                  <h2 className="text-[17px] font-bold">{profile.waitlisted ? 'You’re on the waitlist' : 'The office is checking your photos'}</h2>
                  <p className="mt-1 text-[14.5px] leading-6 text-zinc-300">
                    {profile.waitlisted
                      ? 'Your route is full right now. We’ll confirm a seat or offer another route. You don’t pay anything while you wait.'
                      : `Usually done within ${EXPECTED_REVIEW_HOURS} working hours (Mon–Sat). ${formatPkr(RESERVE_FEE)} reserves your seat, and the office tells you how to pay it.`}
                  </p>
                </section>
                <AlertsCard />
              </>
            ) : null}

            <section aria-labelledby="passport-photo" className="st-card st-rise-2 p-4 sm:p-5">
              <h2 id="passport-photo" className="text-[16px] font-semibold">Your passport photo</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">{tile('photo')}</div>
              <p className="mt-3 text-[13px] leading-5 text-[var(--st-muted)]">Face forward in good light on a plain background. Shown to the office and your driver so you always get on the right van.</p>
            </section>

            <section aria-labelledby="own-cnic" className="st-card st-rise-2 p-4 sm:p-5">
              <h2 id="own-cnic" className="text-[16px] font-semibold">Your CNIC</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">{tile('cnic_front')}{tile('cnic_back')}</div>
              <p className="mt-3 text-[13px] leading-5 text-[var(--st-muted)]">Under 18 with no CNIC? Use your B-Form. If its back is empty, add the same photo twice.</p>
            </section>

            <section aria-labelledby="guardian-cnic" className="st-card st-rise-3 p-4 sm:p-5">
              <h2 id="guardian-cnic" className="text-[16px] font-semibold">{relation} CNIC</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">{tile('guardian_front')}{tile('guardian_back')}</div>
            </section>

            <section aria-labelledby="uni-card" className="st-card st-rise-3 p-4 sm:p-5">
              <h2 id="uni-card" className="text-[16px] font-semibold">Uni ID or admit card <span className="font-normal text-[var(--st-muted)]">(optional)</span></h2>
              <div className="mt-3 grid grid-cols-2 gap-3">{tile('uni_card')}</div>
            </section>

            <p className="flex items-start gap-2 px-1 text-[13.5px] leading-5 text-[var(--st-muted)]">
              <Icon name="shield" size={17} className="mt-px shrink-0 text-[var(--st-good)]" />
              <span>Only the office can see your CNIC photos. Drivers only see your passport photo. <Link prefetch={false} href="/privacy" target="_blank" className="underline underline-offset-4">Privacy policy</Link></span>
            </p>
            <div className="flex flex-wrap gap-x-5 px-1 pb-2 text-[14.5px] font-semibold text-[var(--st-gold-text)]">
              <a href={whatsappLink(`Hi Eagles Elite, I’m joining (ref ${profile.payment_reference ?? ''}) and need help.`)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">Ask the office on WhatsApp</a>
            </div>
          </>
        )}
      </div>
    </OnboardingShell>
  );
}

/** One photo: tap to take or choose it; it uploads by itself and turns into a tick. */
function PhotoTile({ supabase, studentId, kind, label, short, doc, loading, onSaved, say }: {
  supabase: SupabaseClient;
  studentId: string;
  kind: DocumentKind;
  label: string;
  short: string;
  doc: StudentDocument | null;
  loading: boolean;
  onSaved: (doc: StudentDocument, status: string | null) => void;
  say: Say;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ path: string; url: string } | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);

  const bucket = bucketForKind(kind);
  const path = doc?.path ?? null;
  const isPdf = Boolean(path?.endsWith('.pdf'));
  useEffect(() => {
    if (!path || isPdf) return;
    let cancelled = false;
    void supabase.storage.from(bucket).createSignedUrl(path, 3600).then(({ data }) => {
      if (!cancelled && data?.signedUrl) setPreview({ path, url: data.signedUrl });
    });
    return () => {
      cancelled = true;
    };
  }, [bucket, isPdf, path, supabase]);

  const upload = async (file: File) => {
    setError('');
    setBusy(true);
    const wait = window.setTimeout(() => setSlow(true), 6_000);
    try {
      const photo = kind === 'photo' ? file : await compressImage(file);
      if (photo.size > 5 * 1024 * 1024) throw new Error('payload too large');
      const next = uploadPath(studentId, kind, photo);
      const { error: uploadError } = await supabase.storage.from(bucket).upload(next, photo, { contentType: photo.type });
      if (uploadError) throw uploadError;
      const { data, error: saveError } = await supabase.rpc('submit_document', { p_kind: kind, p_path: next });
      if (saveError) throw saveError;
      onSaved({ id: doc?.id ?? next, kind, path: next, status: 'pending', reason: null }, typeof data === 'string' ? data : null);
    } catch (err) {
      const failed = 'The photo did not upload. Check your internet and try again.';
      const message = looksOffline((err as { message?: string }).message) ? failed : friendlyOnboardingError(err, failed);
      setError(message);
      say('error', message);
    } finally {
      window.clearTimeout(wait);
      setSlow(false);
      setBusy(false);
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    if (kind === 'photo') {
      if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return setError('Please pick a photo (JPG, PNG or WebP).');
      if (file.size > 15 * 1024 * 1024) return setError('That image is too large (max 15 MB). Please pick a smaller photo.');
      setError('');
      setCropFile(file);
      return;
    }
    const problem = validateUpload(file);
    if (problem) return setError(problem);
    await upload(file);
  };

  const bad = doc?.status === 'rejected';
  const accepted = doc?.status === 'accepted';
  const locked = accepted && kind !== 'uni_card';
  const state = loading ? 'Loading…' : busy ? 'Saving…' : bad ? 'Take it again' : accepted ? 'Accepted' : doc ? 'Saved' : short;
  const shown = preview && preview.path === path ? preview.url : null;

  return (
    <div className="min-w-0">
      <input
        ref={input}
        type="file"
        accept={kind === 'photo' ? 'image/*' : 'image/*,application/pdf'}
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          void pick(file);
        }}
      />
      {cropFile && (
        <PassportCropper
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onConfirm={(cropped) => {
            setCropFile(null);
            void upload(cropped);
          }}
        />
      )}
      <button
        type="button"
        aria-label={`${label}: ${doc || busy ? state : 'add photo'}`}
        aria-busy={busy || undefined}
        disabled={loading || busy || locked}
        onClick={() => input.current?.click()}
        className={`st-press st-photo ${bad ? 'is-bad' : doc ? 'is-in' : ''}`}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- private signed link
          <img src={shown} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <Icon name={doc ? 'receipt' : 'camera'} size={28} className={doc ? 'text-zinc-300' : 'text-[var(--st-gold)]'} />
        )}
        <span className="st-photo-state">
          {doc && !bad && !busy && <Icon name="check" size={14} strokeWidth={2.8} />}
          {state}
        </span>
      </button>
      <p className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 text-[13px] text-[var(--st-muted)]">
        <span>{kind === 'photo' ? '35×45 passport' : kind === 'uni_card' ? 'One photo' : short}</span>
        {doc && !bad && !locked && !busy && <span aria-hidden="true">Tap to replace</span>}
      </p>
      {bad && doc?.reason && <p className="mt-0.5 text-[13px] leading-5 text-[var(--st-bad-text)]">{doc.reason}</p>}
      {slow && <p role="status" className="mt-0.5 text-[13px] leading-5">Slow internet. Still sending, keep this page open.</p>}
      {error && <p role="alert" className="mt-0.5 text-[13px] leading-5 text-[var(--st-bad-text)]">{error}</p>}
    </div>
  );
}
