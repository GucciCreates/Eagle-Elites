'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Sheet } from '@/components/onboarding/photo-ui';
import { clearDraft } from '@/lib/onboarding/draft';
import { looksOffline, NO_CONNECTION } from '@/lib/offline';
import { createClient } from '@/lib/supabase/client';

/** What goes, what stays, and one button. The account is gone at once. */
export default function DeleteAccount({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setProblem(null);
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      setBusy(false);
      return setProblem(looksOffline(error.message) ? NO_CONNECTION : 'Your account was not deleted. Try again, or ask us on WhatsApp.');
    }
    if (session) clearDraft(`profile:${session.user.id}`);
    await supabase.auth.signOut();
    router.replace('/auth/login?auth=account_deleted');
  };

  return (
    <Sheet title="Delete your account?" onClose={() => !busy && onClose()}>
      <div className="grid gap-4 text-[15.5px] leading-6">
        <p>Your seat ends now. We delete your login, your details, your photos and receipts, and your rides. We can’t bring them back.</p>
        <p className="text-zinc-400">We keep a list of the fees you paid, with your name, for the company’s accounts.</p>
        {problem && <p role="alert" className="font-semibold text-[var(--p-bad)]">{problem}</p>}
        <div className="grid gap-2.5">
          <button type="button" className="ee-btn !border-transparent !bg-[var(--p-bad)] !text-[#fff]" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting…' : 'Delete my account'}</button>
          <button type="button" className="ee-btn ee-btn-secondary" disabled={busy} onClick={onClose}>Keep my account</button>
        </div>
      </div>
    </Sheet>
  );
}
