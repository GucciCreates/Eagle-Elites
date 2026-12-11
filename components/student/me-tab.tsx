'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import PasswordInput from '@/components/password-input';
import WhatsAppOptInCard from '@/components/whatsapp-opt-in-card';
import PhoneAlertsCard from '@/components/student/phone-alerts-card';
import { CardHead, GhostButton, inputClass, Notice, PrimaryButton } from '@/components/student/ui';
import { RecordCard } from '@/components/student/punctuality';
import StreakCard from '@/components/student/streak-card';
import { LeavingCard, ReportCardCard } from '@/components/student/insights';
import { PASSWORD_MIN_LENGTH, validateNewPassword } from '@/lib/auth/form';
import { CONTACTS, WHATSAPP_GENERAL } from '@/lib/brand';
import { initials } from '@/lib/student/trip-live';
import type { Profile } from '@/lib/dashboard/student';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

export default function MeTab({
  supabase,
  demo,
  profile,
  routeName,
  stopName,
  waitMinutes,
  onLogout,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  profile: Profile;
  routeName: string | null;
  stopName: string | null;
  waitMinutes: number;
  onLogout: () => void;
  say: Say;
}) {
  const details = [
    { label: 'Email', value: profile.email },
    { label: 'Campus', value: profile.institution ?? 'Not set' },
    { label: 'Route', value: routeName ?? 'Not assigned yet' },
    { label: 'Usual stop', value: stopName ?? 'Not set' },
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <section aria-label="My details" className="st-card st-rise p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-yellow-300/30 to-yellow-500/10 text-xl font-extrabold text-[var(--st-gold-text)]">
              {initials(profile.full_name)}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-extrabold tracking-tight">{profile.full_name}</h1>
              <span
                className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${profile.fee_status === 'paid' ? 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]' : 'bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]'}`}
              >
                {profile.fee_status === 'paid' ? 'Fees paid' : 'Fee due'}
              </span>
            </div>
          </div>
          <dl className="mt-4 divide-y divide-[var(--st-line)]">
            {details.map((row) => (
              <div key={row.label} className="flex min-h-12 items-center gap-3 py-2">
                <dt className="w-24 shrink-0 text-sm text-[var(--st-muted)]">{row.label}</dt>
                <dd className="min-w-0 flex-1 truncate text-right text-[15px] font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-[var(--st-muted)]">To change your route or stop, message the office.</p>
        </section>

        <WhatsAppOptInCard profileId={profile.id} phone={profile.phone} optIn={profile.whatsapp_opt_in} demo={demo} />
        <PhoneAlertsCard supabase={supabase} studentId={profile.id} demo={demo} say={say} />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <ReportCardCard supabase={supabase} demo={demo} studentId={profile.id} />
        <StreakCard supabase={supabase} demo={demo} studentId={profile.id} />
        <RecordCard supabase={supabase} demo={demo} studentId={profile.id} waitMinutes={waitMinutes} say={say} />
        <HelpCard supabase={supabase} demo={demo} studentId={profile.id} say={say} />
        <PasswordCard supabase={supabase} demo={demo} say={say} />
        <LeavingCard supabase={supabase} demo={demo} studentId={profile.id} say={say} />
        <GhostButton onClick={onLogout} className="st-rise-4 w-full text-[var(--st-bad-text)]">
          <Icon name="logout" size={18} /> Log out
        </GhostButton>
      </div>
    </div>
  );
}

function HelpCard({ supabase, demo, studentId, say }: { supabase: SupabaseClient; demo: boolean; studentId: string; say: Say }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!message.trim()) return;
    setSending(true);
    const { error } = demo ? { error: null } : await supabase.from('help_messages').insert({ student_id: studentId, message: message.trim() });
    setSending(false);
    if (error) {
      say('error', 'Could not send. Try WhatsApp instead.');
      return;
    }
    setMessage('');
    say('ok', 'Message sent. The office will reply soon.');
  };

  return (
    <section aria-labelledby="help-title" className="st-card st-rise-2 p-5 sm:p-6">
      <CardHead id="help-title" title="Need help?" hint="Questions about your route, times or fees." />
      <div className="grid grid-cols-2 gap-2">
        <a href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer" className="st-press flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--st-good-soft)] text-[15px] font-bold text-[var(--st-good-text)]">
          <Icon name="whatsapp" size={18} /> WhatsApp
        </a>
        <a href={`tel:+${CONTACTS[0].e164}`} className="st-press flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--st-line-strong)] text-[15px] font-bold">
          <Icon name="phone" size={18} /> Call office
        </a>
      </div>
      <label className="mt-4 block text-sm font-semibold text-zinc-300">
        Or write to us here
        <textarea value={message} maxLength={2000} rows={3} onChange={(event) => setMessage(event.target.value)} placeholder="Type your message…" className={`${inputClass} mt-2 py-3`} />
      </label>
      <PrimaryButton className="mt-3" onClick={() => void send()} disabled={!message.trim() || sending} busy={sending}>
        {sending ? 'Sending…' : 'Send message'}
      </PrimaryButton>
    </section>
  );
}

function PasswordCard({ supabase, demo, say }: { supabase: SupabaseClient; demo: boolean; say: Say }) {
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const invalid = validateNewPassword(password);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    setError('');
    const { error: updateError } = demo ? { error: null } : await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setPassword('');
    say('ok', 'Password changed');
  };

  return (
    <section aria-labelledby="password-title" className="st-card st-rise-3 p-5 sm:p-6">
      <CardHead id="password-title" title="Change password" hint={`At least ${PASSWORD_MIN_LENGTH} characters.`} />
      <label htmlFor="new-password" className="sr-only">
        New password
      </label>
      <PasswordInput id="new-password" value={password} autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} placeholder="New password" className={inputClass} />
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <PrimaryButton className="mt-3" onClick={() => void save()} disabled={!password || saving} busy={saving}>
        {saving ? 'Saving…' : 'Update password'}
      </PrimaryButton>
    </section>
  );
}
