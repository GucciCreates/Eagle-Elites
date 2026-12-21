'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import PassportCropper from '@/components/student/passport-cropper';
import { PrimaryButton } from '@/components/student/ui';
import { PHOTO_BUCKET, type StudentDocument } from '@/lib/onboarding/documents';
import { friendlyOnboardingError } from '@/lib/onboarding/errors';
import { uploadPath } from '@/lib/upload/compress';

/**
 * Calm Home card for already-active riders who haven't added a passport photo
 * yet (or whose photo was sent back by the office). Never blocks booking.
 */
export default function PassportPhotoCard({
  supabase,
  studentId,
  say,
}: {
  supabase: SupabaseClient;
  studentId: string;
  say: (tone: 'ok' | 'warn' | 'error', text: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [doc, setDoc] = useState<StudentDocument | null | undefined>(undefined);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void supabase
      .from('student_documents')
      .select('id, kind, path, status, reason')
      .eq('student_id', studentId)
      .eq('kind', 'photo')
      .maybeSingle()
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        // Hide quietly if the table/migration isn't on the server yet.
        if (loadError) setDoc({ id: 'skip', kind: 'photo', path: '', status: 'accepted', reason: null });
        else setDoc((data as StudentDocument | null) ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, supabase]);

  // Still loading, or photo is already in and not rejected.
  if (doc === undefined || (doc && doc.status !== 'rejected')) return null;

  const upload = async (cropped: File) => {
    setBusy(true);
    setError('');
    try {
      const next = uploadPath(studentId, 'photo', cropped);
      const { error: uploadError } = await supabase.storage.from(PHOTO_BUCKET).upload(next, cropped, { contentType: cropped.type });
      if (uploadError) throw uploadError;
      const { error: saveError } = await supabase.rpc('submit_document', { p_kind: 'photo', p_path: next });
      if (saveError) throw saveError;
      setDoc({ id: doc?.id ?? next, kind: 'photo', path: next, status: 'pending', reason: null });
      say('ok', 'Passport photo saved');
    } catch (err) {
      const message = friendlyOnboardingError(err, 'The photo did not upload. Check your connection and try again.');
      setError(message);
      say('error', message);
    } finally {
      setBusy(false);
    }
  };

  const rejected = doc?.status === 'rejected';

  return (
    <section
      aria-label="Passport photo"
      className={`st-card st-rise p-4 ${rejected ? '!border-red-300/35' : ''}`}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Add passport photo"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
            setError('Please pick a photo (JPG, PNG or WebP).');
            return;
          }
          if (file.size > 15 * 1024 * 1024) {
            setError('That image is too large (max 15 MB). Please pick a smaller photo.');
            return;
          }
          setError('');
          setCropFile(file);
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
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${rejected ? 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]' : 'bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]'}`}>
          <Icon name="camera" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold leading-snug text-white">
            {rejected ? 'Passport photo needs another try' : 'Add your passport photo'}
          </h2>
          <p className="mt-1 text-[14px] leading-5 text-zinc-300">
            {rejected && doc?.reason
              ? doc.reason
              : 'Shown to the office and your driver so you always get on the right van. You can still book rides as usual.'}
          </p>
          {error && <p role="alert" className="mt-2 text-[13.5px] text-[var(--st-bad-text)]">{error}</p>}
          <PrimaryButton
            busy={busy}
            disabled={busy}
            onClick={() => input.current?.click()}
            className="mt-3 !min-h-11"
          >
            {rejected ? 'Upload new photo' : 'Add photo'}
          </PrimaryButton>
        </div>
      </div>
    </section>
  );
}
