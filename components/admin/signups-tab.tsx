'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/ui/icons';
import { useToaster } from '@/components/ui/toast';
import { adminApi } from '@/lib/admin/api';
import { daysSince, reminderText, STEP_LABEL, type SignupStep, type UnfinishedSignup } from '@/lib/admin/signups';
import { normalizePkPhone } from '@/lib/phone';
import { card } from './ui';

const STEP_TONE: Record<SignupStep, string> = {
  confirm_email: 'bg-zinc-800 text-zinc-300',
  profile: 'bg-sky-400/10 text-sky-200',
  payment: 'bg-yellow-300/10 text-yellow-200',
};

const ago = (iso: string, nowMs: number) => {
  const days = daysSince(iso, nowMs);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

/**
 * People › "Started, not finished": everyone who opened an account but never
 * sent an application, with how far they got and a one-tap reminder. Nothing
 * is sent by itself: WhatsApp and email open on the office's own phone.
 */
export default function SignupsTab() {
  const [rows, setRows] = useState<UnfinishedSignup[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const say = useToaster();

  useEffect(() => {
    void adminApi<{ signups: UnfinishedSignup[] }>('/api/admin/signups').then((result) => {
      if (result.ok) setRows(result.signups);
      else setError(result.error);
    });
  }, []);

  const mark = (id: string, remindedAt: string) => setRows((current) => current?.map((row) => (row.id === id ? { ...row, lastRemindedAt: remindedAt } : row)) ?? null);

  // The link opens straight away; the reminder is noted in the background.
  const noteReminder = (row: UnfinishedSignup, channel: 'whatsapp' | 'email') => {
    mark(row.id, new Date().toISOString());
    void adminApi('/api/admin/signups', { method: 'POST', body: { id: row.id, action: 'reminded', channel } });
  };

  const resend = async (row: UnfinishedSignup) => {
    setBusy(row.id);
    const result = await adminApi<{ remindedAt: string }>('/api/admin/signups', { method: 'POST', body: { id: row.id, action: 'resend' } });
    setBusy(null);
    if (!result.ok) {
      say('error', result.error);
      return;
    }
    mark(row.id, result.remindedAt);
    say('ok', `Confirmation email sent again to ${row.email}.`);
  };

  const site = typeof window === 'undefined' ? '' : window.location.origin;
  const counts = (rows ?? []).reduce<Record<SignupStep, number>>((all, row) => ({ ...all, [row.step]: all[row.step] + 1 }), { confirm_email: 0, profile: 0, payment: 0 });

  return (
    <div className="space-y-6">
      <section className={card} aria-labelledby="signups-title">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Started, not finished</p>
        <h2 id="signups-title" className="mt-1 text-xl font-semibold text-white">Unfinished sign-ups</h2>
        <p className="mt-1 text-sm text-zinc-400">People who opened an account but never sent their application. A short reminder often brings them back.</p>
        {rows && rows.length > 0 && (
          <dl className="mt-4 grid grid-cols-3 gap-2">
            {(Object.keys(STEP_LABEL) as SignupStep[]).map((step) => (
              <div key={step} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <dt className="text-xs text-zinc-400">{STEP_LABEL[step]}</dt>
                <dd className="ee-mono mt-1 text-xl font-semibold text-white">{counts[step]}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className={card} aria-label="People to remind">
        {error && <p role="alert" className="mb-4 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{error}</p>}
        {!rows ? (
          !error && <p className="text-sm text-zinc-500">Loading sign-ups…</p>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">Everyone who signed up has sent their application.</p>
        ) : (
          <ul className="divide-y divide-zinc-800">
            {rows.map((row) => {
              const text = reminderText(row.step, row.name, site);
              const phone = normalizePkPhone(row.phone);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{row.name ?? row.email ?? 'No name yet'}</p>
                    {row.name && row.email && <p className="truncate text-xs text-zinc-400">{row.email}</p>}
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${STEP_TONE[row.step]}`}>{STEP_LABEL[row.step]}</span>
                      <span>Signed up {ago(row.createdAt, nowMs)}</span>
                      {row.lastRemindedAt && <span className="text-emerald-300">Reminded {ago(row.lastRemindedAt, nowMs)}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {phone && (
                      <a
                        href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => noteReminder(row, 'whatsapp')}
                        aria-label={`Remind ${row.name ?? row.email} on WhatsApp`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-700/60 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
                      >
                        <Icon name="whatsapp" size={14} />
                        WhatsApp
                      </a>
                    )}
                    {row.step === 'confirm_email' ? (
                      <button
                        type="button"
                        disabled={busy === row.id}
                        onClick={() => void resend(row)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-zinc-700 px-3 text-xs font-semibold text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
                      >
                        <Icon name="mail" size={14} />
                        {busy === row.id ? 'Sending…' : 'Resend confirmation'}
                      </button>
                    ) : (
                      row.email && (
                        <a
                          href={`mailto:${row.email}?subject=${encodeURIComponent('Your Eagle Elites sign-up')}&body=${encodeURIComponent(text)}`}
                          onClick={() => noteReminder(row, 'email')}
                          aria-label={`Remind ${row.name ?? row.email} by email`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-zinc-700 px-3 text-xs font-semibold text-zinc-200 hover:border-zinc-500"
                        >
                          <Icon name="mail" size={14} />
                          Email
                        </a>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 text-xs text-zinc-500">Reminders open on your own phone or email, so you see every message before it goes. Each one is noted in the Activity log.</p>
      </section>
    </div>
  );
}
