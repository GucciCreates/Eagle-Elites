'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import JoiningWait from '@/components/onboarding/joining-wait';
import { Toast, type StudentToast } from '@/components/onboarding/photo-ui';
import PhotosStep from '@/components/onboarding/photos-step';
import { useJoining } from '@/lib/onboarding/use-joining';

/** Step 3: the CNIC photos, then the wait for the office. */
export default function OnboardingPhotos() {
  const router = useRouter();
  const { supabase, profile, setProfile, routeName, failed, reload } = useJoining('/onboarding/photos');
  const [toast, setToast] = useState<StudentToast | null>(null);
  const toastId = useRef(0);
  const say = useCallback((tone: StudentToast['tone'], text: string) => {
    toastId.current += 1;
    setToast({ id: toastId.current, tone, text });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);

  /** The application moved on while the page was open. */
  const onStatus = useCallback(
    (status: string, startDate?: string | null) => {
      if (status === 'rejected') return router.push('/onboarding/pending');
      setProfile((current) => current && { ...current, status, fee_start_date: startDate ?? current.fee_start_date });
    },
    [router, setProfile],
  );

  if (!profile) return <JoiningWait current={3} failed={failed} onRetry={() => void reload()} />;
  return (
    <>
      <div className="st-app !bg-transparent" data-student-theme="light">
        <Toast toast={toast} onClose={closeToast} />
      </div>
      <PhotosStep supabase={supabase} profile={profile} routeName={routeName} onStatus={onStatus} onOpen={() => router.push('/dashboard')} say={say} />
    </>
  );
}
