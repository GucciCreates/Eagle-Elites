'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import PasswordInput from '@/components/password-input';
import WhatsAppOptInRow from '@/components/student/whatsapp-opt-in-row';
import PhoneAlertsRow from '@/components/student/phone-alerts-row';
import { CardHead, Glyph, GhostButton, inputClass, Notice, PrimaryButton } from '@/components/student/ui';
import { LeavingCard } from '@/components/student/insights';
import { PASSWORD_MIN_LENGTH, validateNewPassword } from '@/lib/auth/form';
import { BRAND, CONTACTS, WHATSAPP_GENERAL } from '@/lib/brand';
import { getPakistanDate } from '@/lib/date/pakistan';
import { feeState } from '@/lib/fees';
import { initials } from '@/lib/student/trip-live';
import type { Profile } from '@/lib/dashboard/student';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

export default function MeTab({
  supabase,
  demo,
  profile,
  routeName,
  stopName,
  reference,
  before,
  record,
  driver,
  onLogout,
  say,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  profile: Profile;
  routeName: string | null;
  stopName: string | null;
  /** The code the rider puts in a fee transfer ("EE-NUST-402"). */
  reference: string | null;
  /** Things to finish first: ride rules, a missing answer. */
  before?: ReactNode;
  /** The score. */
  record?: ReactNode;
  /** Today's driver and the office's checks. */
  driver?: ReactNode;
  onLogout: () => void;
  say: Say;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {before}
        <IdCard profile={profile} routeName={routeName} stopName={stopName} reference={reference} />
        {record}
        {driver}
        <section aria-labelledby="alerts-title" className="st-card st-rise-2 px-4 pb-1 pt-[18px]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="alerts-title" className="text-[16px] font-semibold">Alerts</h2>
            <Icon name="bell" size={19} className="text-[var(--st-muted)]" />
          </div>
          <div className="divide-y divide-[var(--st-line)]">
            <WhatsAppOptInRow profileId={profile.id} phone={profile.phone} optIn={profile.whatsapp_opt_in} demo={demo} />
            <PhoneAlertsRow supabase={supabase} studentId={profile.id} demo={demo} say={say} />
          </div>
        </section>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <HelpCard supabase={supabase} demo={demo} studentId={profile.id} say={say} />
        <PasswordCard supabase={supabase} demo={demo} say={say} />
        {profile.status === 'active' && <LeavingCard supabase={supabase} demo={demo} studentId={profile.id} say={say} />}
        <GhostButton onClick={onLogout} className="st-rise-4 w-full text-[var(--st-bad-text)]">
          <Icon name="logout" size={18} /> Log out
        </GhostButton>
      </div>
    </div>
  );
}

/** The rider's card: who they are, whether they ride and have paid, and where. */
function IdCard({ profile, routeName, stopName, reference }: { profile: Profile; routeName: string | null; stopName: string | null; reference: string | null }) {
  const active = profile.status === 'active';
  const owes = feeState(profile, getPakistanDate(), 0).owed > 0;
  const details = [
    { label: 'Campus', value: profile.institution ?? 'Not set' },
    { label: 'Route', value: routeName ?? 'Not assigned yet' },
    { label: 'Usual stop', value: stopName ?? 'Not set' },
    { label: 'Email', value: profile.email },
  ];
  return (
    <section aria-label="My details" className="st-card st-id st-rise relative overflow-hidden p-5">
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized brand file */}
      <img src={BRAND.logoSrc} alt="" width={240} height={240} className="pointer-events-none absolute -bottom-8 -right-12 h-60 w-60 rounded-full opacity-[0.09] grayscale" />
      <span aria-hidden="true" className="st-id-corner" />
      <div className="relative flex items-center gap-4">
        <span className="grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full border-[2.5px] border-[var(--st-gold)] bg-[#1d2129] text-[25px] font-bold text-[var(--st-gold)]">{initials(profile.full_name)}</span>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-[20px] font-bold leading-tight tracking-tight">{profile.full_name}</h2>
          <p
            className={`mt-1.5 inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-medium ${
              active && !owes ? 'border-emerald-400/50 bg-[var(--st-good-soft)] text-[var(--st-good-text)]' : active ? 'border-yellow-300/40 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' : 'border-[var(--st-line-strong)] text-zinc-300'
            }`}
          >
            <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-current" />
            {active ? `Active rider · ${owes ? 'Fee due' : 'Fees up to date'}` : 'Not riding yet'}
          </p>
        </div>
      </div>
      {reference && (
        <p className="relative mt-4 flex items-center justify-between gap-3 rounded-xl border border-yellow-300/25 bg-black/25 px-3.5 py-2">
          <span className="text-[12.5px] uppercase tracking-[0.04em] text-[var(--st-muted)]">Student ref</span>
          <span className="ee-mono text-[15px] text-[var(--st-gold-text)]">{reference}</span>
        </p>
      )}
      <div aria-hidden="true" className="relative mt-4 border-t-2 border-dashed border-[var(--st-line-strong)]" />
      <dl className="relative mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
        {details.map((row) => (
          <div key={row.label} className={`min-w-0 ${row.label === 'Email' ? 'col-span-2' : ''}`}>
            <dt className="text-[12.5px] uppercase tracking-[0.04em] text-[var(--st-muted)]">{row.label}</dt>
            <dd className="mt-0.5 text-[15.5px] font-semibold leading-snug [overflow-wrap:anywhere]">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="relative mt-4 text-[12.5px] text-[var(--st-muted)]">To change your route or stop, message the office.</p>
    </section>
  );
}

type HelpThread = { id: string; message: string; reply: string | null; status: string; created_at: string };

const helpDate = (iso: string) => new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });

function HelpCard({ supabase, demo, studentId, say }: { supabase: SupabaseClient; demo: boolean; studentId: string; say: Say }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  /** This student's latest messages and the office's replies. */
  const [threads, setThreads] = useState<HelpThread[]>([]);

  useEffect(() => {
    if (demo) return;
    let cancelled = false;
    void supabase
      .from('help_messages')
      .select('id, message, reply, status, created_at')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .limit(5)
      .then(({ data, error }) => {
        if (!cancelled && !error) setThreads((data ?? []) as HelpThread[]);
      });
    return () => {
      cancelled = true;
    };
  }, [demo, studentId, supabase]);

  const send = async () => {
    if (!message.trim()) return;
    setSending(true);
    const { data, error } = demo
      ? { data: null, error: null }
      : await supabase.from('help_messages').insert({ student_id: studentId, message: message.trim() }).select('id, message, reply, status, created_at').maybeSingle();
    setSending(false);
    if (error) {
      say('error', 'Could not send. Try WhatsApp instead.');
      return;
    }
    if (data) setThreads((list) => [data as HelpThread, ...list].slice(0, 5));
    setMessage('');
    say('ok', 'Message sent. The office will reply soon.');
  };

  return (
    <section aria-labelledby="help-title" className="st-card st-rise-2 p-4 pt-[18px]">
      <h2 id="help-title" className="text-[16px] font-semibold">Need help?</h2>
      <div className="mt-3.5 grid grid-cols-2 gap-3">
        <a href={WHATSAPP_GENERAL} target="_blank" rel="noopener noreferrer" className="st-press flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-[var(--st-good-soft)] px-1 text-[14px] font-semibold text-[var(--st-good)] min-[420px]:text-[15px]">
          <Icon name="whatsapp" size={20} className="shrink-0" /> WhatsApp office
        </a>
        <a href={`tel:+${CONTACTS[0].e164}`} className="st-press flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[var(--st-line-strong)] bg-[var(--st-raised)] px-1 text-[14px] font-semibold min-[420px]:text-[15px]">
          <Icon name="phone" size={19} className="shrink-0 text-zinc-400" /> Call office
        </a>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="mt-3.5 flex items-end gap-1 rounded-xl border border-[var(--st-line-strong)] bg-[#0b1016] p-1 pl-4 focus-within:border-[var(--st-gold)]"
      >
        <label htmlFor="help-message" className="sr-only">
          Message the office
        </label>
        {/* Grows with the message, up to a few lines. */}
        <textarea
          id="help-message"
          value={message}
          maxLength={2000}
          rows={message.length > 34 ? Math.min(5, Math.ceil(message.length / 34) + message.split('\n').length - 1) : Math.min(5, message.split('\n').length)}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Message the office or report an issue…"
          className="min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 text-white outline-none placeholder:text-[15px] placeholder:text-zinc-500"
        />
        <button type="submit" aria-label="Send message" disabled={!message.trim() || sending} className="st-press grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[var(--st-gold-text)] disabled:opacity-50">
          <Glyph name="send" size={21} className={sending ? 'animate-pulse' : ''} />
        </button>
      </form>
      {threads.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[13px] font-semibold text-[var(--st-muted)]">Your messages</h3>
          <ul className="mt-2 space-y-2.5">
            {threads.map((thread) => (
              <li key={thread.id} className="rounded-xl border border-[var(--st-line)] bg-[var(--st-raised)] p-3">
                <p className="flex items-baseline justify-between gap-3 text-xs text-zinc-500">
                  <span>You · {helpDate(thread.created_at)}</span>
                  <span className={thread.reply ? 'text-[var(--st-good)]' : ''}>{thread.reply ? 'Replied' : thread.status === 'resolved' ? 'Closed' : 'Waiting for a reply'}</span>
                </p>
                <p className="mt-1 whitespace-pre-line break-words text-[14px] leading-5 text-zinc-200">{thread.message}</p>
                {thread.reply && (
                  <div className="mt-2.5 border-l-2 border-[var(--st-gold)] pl-3">
                    <p className="text-xs font-semibold text-[var(--st-gold-text)]">Office</p>
                    <p className="mt-0.5 whitespace-pre-line break-words text-[14px] leading-5 text-white">{thread.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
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
