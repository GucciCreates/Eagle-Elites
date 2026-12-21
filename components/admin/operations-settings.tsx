'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import Icon from '@/components/ui/icons';
import { paddedTime } from '@/lib/dashboard/student';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, formatClock, LATEST_EVENING_CUTOFF, PLAN_TIME, type OperationsSettings } from '@/lib/settings/operations';
import { cutoffSteps } from '@/lib/settings/cutoff-steps';
import { normalizePkPhone } from '@/lib/phone';
import { Pill, Switch } from './kit';
import { card, input, label, panel } from './ui';
import { useToaster } from '@/components/ui/toast';

/** The day's cutoffs in order. Evenly spaced, because the evening ones are minutes apart. */
function CutoffTimeline({ form }: { form: OperationsSettings }) {
  const steps = cutoffSteps(form);
  return (
    <ol aria-label="Cutoffs through the day" className="relative mt-6 flex">
      <span aria-hidden="true" className="absolute inset-x-0 top-[7px] h-1.5 rounded-full bg-zinc-800" />
      {steps.map((step, index) => {
        const gold = step.kind !== 'return';
        const joined = steps[index + 1]?.kind !== undefined && (steps[index + 1].kind !== 'return') === gold;
        return (
          <li key={step.kind + step.time} className="relative flex min-w-0 flex-1 flex-col items-center px-0.5 text-center">
            {joined && <span aria-hidden="true" className={`absolute left-1/2 top-[9px] h-0.5 w-full ${gold ? 'bg-yellow-400' : 'bg-sky-400'}`} />}
            <span aria-hidden="true" className={`relative h-5 w-5 rounded-full border-2 border-yellow-400 ${gold ? 'bg-yellow-400' : 'bg-sky-400'} ${step.kind === 'publish' ? 'shadow-[0_0_0_4px_rgba(232,187,64,0.25)]' : 'shadow-[inset_0_0_0_2px_#0d1219]'}`} />
            <span className="ee-mono mt-2 whitespace-nowrap text-[12px] font-semibold text-white sm:text-[13px]">{paddedTime(step.time)}</span>
            <span className="mt-0.5 text-[11px] leading-tight text-zinc-400 sm:text-xs">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

type WhatsAppState = { whatsapp: boolean; serviceRole: boolean; cronSecret: boolean };

/** Whether WhatsApp really sends, and how the last month's messages went. */
function WhatsAppCard({ form, canEdit, onToggle, onOpen }: { form: OperationsSettings; canEdit: boolean; onToggle: (on: boolean) => void; onOpen: () => void }) {
  const [supabase] = useState(() => createClient());
  const [status, setStatus] = useState<WhatsAppState | null | 'unknown'>(null);
  const [sent, setSent] = useState<{ ok: number; all: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void supabase.auth
      .getSession()
      .then(({ data }) => fetch('/api/whatsapp/status', { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } }))
      .then(async (res) => {
        if (!cancelled) setStatus(res.ok ? ((await res.json()) as WhatsAppState) : 'unknown');
      })
      .catch(() => {
        if (!cancelled) setStatus('unknown');
      });
    void supabase
      .from('whatsapp_messages')
      .select('status')
      .in('status', ['sent', 'failed'])
      .order('created_at', { ascending: false })
      .limit(500)
      .then(({ data, error }) => {
        if (!cancelled && !error && data?.length) setSent({ ok: data.filter((row) => row.status === 'sent').length, all: data.length });
      });
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const on = status !== null && status !== 'unknown' ? status : null;
  const connected = Boolean(on?.whatsapp && on.serviceRole);
  const row = 'flex min-h-14 items-center justify-between gap-4 border-t border-zinc-800 py-2.5 text-sm text-zinc-200';
  return (
    <section aria-labelledby="wa-card-title" className={`${panel} p-4 sm:p-5`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#25c063] text-[#fff]">
          <Icon name="whatsapp" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="wa-card-title" className="text-[15px] font-semibold text-white">
            WhatsApp Cloud API
          </h3>
          <p className="text-xs text-zinc-400">The connection that sends riders their messages</p>
        </div>
        <Pill tone={connected ? 'good' : status === null || status === 'unknown' ? 'muted' : 'warn'}>{status === null ? 'Checking…' : status === 'unknown' ? 'Can’t check' : connected ? 'Connected' : 'Not connected'}</Pill>
      </div>
      <div className="mt-3.5">
        {sent && (
          <div className={row}>
            <span>Delivered, last {sent.all} messages</span>
            <span className="flex items-center gap-3">
              <span aria-hidden="true" className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-zinc-800 sm:block">
                <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(sent.ok / sent.all) * 100}%` }} />
              </span>
              <span className="ee-mono font-semibold text-emerald-300">{Math.round((sent.ok / sent.all) * 100)}%</span>
            </span>
          </div>
        )}
        <div className={row}>
          <span>
            Driver trip updates
            <span className="block text-xs text-zinc-400">“On the way”, “I’m here” and delays. Each message is paid.</span>
          </span>
          <Switch on={form.trip_whatsapp} disabled={!canEdit} label="WhatsApp riders when the driver updates a trip" onChange={onToggle} />
        </div>
        <div className={row}>
          <span>
            Nightly jobs
            <span className="block text-xs text-zinc-400">Tomorrow’s plan, seat reminders and fee reminders</span>
          </span>
          {on ? <Pill tone={on.cronSecret ? 'good' : 'warn'}>{on.cronSecret ? 'Running' : 'Not set up'}</Pill> : <span className="text-zinc-400">—</span>}
        </div>
        <button type="button" onClick={onOpen} className="flex min-h-11 w-full items-center justify-between border-t border-zinc-800 pt-2 text-[13px] font-medium text-yellow-300">
          {connected || !on ? 'Message log and test message' : 'See what is missing'} <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}

/** Setup › Operations: the day's cutoffs, the nightly plan, punctuality rules and WhatsApp. */
export default function OperationsSettingsCard({ canEdit, canEditDiscount = false, onOpenTab }: { canEdit: boolean; canEditDiscount?: boolean; onOpenTab: (tab: string) => void }) {
  const [supabase] = useState(() => createClient());
  const [form, setForm] = useState<OperationsSettings>(DEFAULT_OPERATIONS_SETTINGS);
  const [saved, setSaved] = useState<OperationsSettings>(DEFAULT_OPERATIONS_SETTINGS);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const say = useToaster();
  const [discountText, setDiscountText] = useState('');

  useEffect(() => {
    void fetchOperationsSettings(supabase).then((settings) => {
      if (settings) {
        setForm(settings);
        setSaved(settings);
        setDiscountText(settings.clean_month_discount_pkr ? String(settings.clean_month_discount_pkr) : '');
      } else setAvailable(false);
      setLoading(false);
    });
  }, [supabase]);

  const value = useMemo((): OperationsSettings => {
    const discount = Number(discountText);
    return { ...form, clean_month_discount_pkr: discountText && discount >= 1 && discount <= 100000 ? Math.round(discount) : null };
  }, [discountText, form]);
  const changed = JSON.stringify(value) !== JSON.stringify(saved);
  const tooLate = form.skip_cutoff > LATEST_EVENING_CUTOFF || form.pickup_cutoff > LATEST_EVENING_CUTOFF;

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from('app_settings').upsert({ key: 'operations', value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    setSaving(false);
    if (error) return say('error', 'Could not save. Try again.');
    setSaved(value);
    say('ok', 'Operations settings saved.');
  };

  const control = 'ee-mono min-h-10 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[13px] text-white outline-none focus:border-yellow-400 disabled:opacity-60';
  const clock = (key: 'skip_cutoff' | 'pickup_cutoff' | 'return_cutoff' | 'late_return_cutoff' | 'late_return_from', name: string, hint: string) => (
    <label className="flex min-h-14 items-center justify-between gap-4 border-t border-zinc-800 px-3.5 py-2">
      <span className="min-w-0 text-sm text-zinc-200">
        {name}
        <span className="block text-xs text-zinc-400">{hint}</span>
      </span>
      <input type="time" required aria-label={name} max={key === 'skip_cutoff' || key === 'pickup_cutoff' ? LATEST_EVENING_CUTOFF : undefined} value={form[key]} disabled={!canEdit} onChange={(event) => event.target.value && setForm((current) => ({ ...current, [key]: event.target.value.slice(0, 5) }))} className={`${control} shrink-0`} />
    </label>
  );
  const rule = (name: string, hint: string, field: ReactNode) => (
    <label className="flex min-h-16 items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5">
      <span className="min-w-0 text-sm text-zinc-200">
        {name}
        <span className="block text-xs text-zinc-400">{hint}</span>
      </span>
      {field}
    </label>
  );

  if (loading)
    return (
      <div role="status" aria-label="Loading settings" className="grid gap-4 xl:grid-cols-2">
        <span className="h-80 animate-pulse rounded-2xl bg-zinc-800/50" />
        <span className="h-80 animate-pulse rounded-2xl bg-zinc-800/50" />
      </div>
    );
  if (!available) return <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">These settings appear once the admin-operations database update is applied.</p>;

  return (
    <>
      <div className="grid items-start gap-x-4 gap-y-6 xl:grid-cols-2">
        <section aria-labelledby="ops-settings-title" className="space-y-4">
          <h2 id="ops-settings-title" className="text-base font-semibold text-white">
            Daily cutoffs and tomorrow&rsquo;s plan
          </h2>
          <div className={`${panel} p-4 sm:p-5`}>
            <h3 className="text-[15px] font-semibold text-white">Cutoff timeline</h3>
            <p className="mt-0.5 text-[13px] text-zinc-400">What closes when, in order, Pakistan time</p>
            <CutoffTimeline form={form} />
            <div className="mt-6 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/40">
              <h3 className="bg-zinc-800/60 px-3.5 py-2.5 text-[13px] font-semibold text-white">Daily cutoff times</h3>
              {clock('skip_cutoff', '“Not riding” for tomorrow', 'Riders can cancel tomorrow until this time')}
              {clock('pickup_cutoff', 'Tomorrow’s pickup time', 'Riders can pick or change it until this time')}
              {clock('return_cutoff', 'Early returns today', `Returns before ${formatClock(form.late_return_from)} close at this time`)}
              {clock('late_return_cutoff', 'Later returns today', `Returns from ${formatClock(form.late_return_from)} close at this time`)}
              {clock('late_return_from', 'Later returns start from', 'Returns at or after this time count as “later”')}
            </div>
            {tooLate && <p role="alert" className="mt-2 text-xs text-amber-200">Tomorrow&rsquo;s plan goes out at {formatClock(PLAN_TIME)}, so &ldquo;not riding&rdquo; and pickup times must close by {formatClock(LATEST_EVENING_CUTOFF)}.</p>}
            {form.late_return_cutoff < form.return_cutoff && <p className="mt-2 text-xs text-amber-200">Later returns close before the early ones. Check the times.</p>}
          </div>
          <div className={`rounded-2xl border p-4 sm:p-5 ${form.auto_plan ? 'border-yellow-400/60 bg-yellow-400/[0.1]' : 'border-zinc-800 bg-zinc-900/80'}`}>
            <h3 className="text-[15px] font-semibold text-white">Send out tomorrow&rsquo;s plan</h3>
            <div className="mt-3 flex items-start gap-3">
              <Switch on={form.auto_plan} disabled={!canEdit} label="Publish tomorrow’s trips automatically" onChange={(on) => setForm((current) => ({ ...current, auto_plan: on }))} />
              <p className="text-sm text-zinc-200">
                Publish tomorrow&rsquo;s trips automatically at about 9:30 PM
                <span className="mt-0.5 block text-xs text-zinc-400">Every rider gets a van and driver. Trips you set by hand are kept.</span>
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="rules-title" className="space-y-4">
          <h2 id="rules-title" className="text-base font-semibold text-white">
            Punctuality rules and WhatsApp
          </h2>
          <div className={`${panel} p-4 sm:p-5`}>
            <h3 className="text-[15px] font-semibold text-white">Punctuality and fees</h3>
            <div className="mt-3.5 space-y-2.5">
              {rule(
                'Van waits at a stop',
                'Counted from the driver’s “I’m here”',
                <select aria-label="Van waits at a stop" value={form.wait_minutes} disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, wait_minutes: Number(event.target.value) }))} className={`${control} shrink-0`}>
                  {Array.from({ length: 15 }, (_, index) => index + 1).map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes} min
                    </option>
                  ))}
                </select>,
              )}
              {rule(
                'Share a van when a home route has fewer than',
                'The board then suggests a nearby home route’s van, if it has room.',
                <select aria-label="Share a van when a home route has fewer than" value={form.small_group} disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, small_group: Number(event.target.value) }))} className={`${control} shrink-0`}>
                  <option value={0}>Never</option>
                  {Array.from({ length: 14 }, (_, index) => index + 2).map((count) => (
                    <option key={count} value={count}>
                      {count} students
                    </option>
                  ))}
                </select>,
              )}
              {rule(
                'Days to pay a fee',
                'After each student’s own fee date. Then they show as Unpaid in Money › Fees.',
                <select aria-label="Days to pay a fee" value={form.fee_grace_days} disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, fee_grace_days: Number(event.target.value) }))} className={`${control} shrink-0`}>
                  {Array.from({ length: 16 }, (_, index) => index).map((days) => (
                    <option key={days} value={days}>
                      {days === 0 ? 'Same day' : `${days} day${days === 1 ? '' : 's'}`}
                    </option>
                  ))}
                </select>,
              )}
              {rule(
                'Clean-month discount',
                canEditDiscount ? 'Score of 70 or more and the fee on time. Taken off by hand.' : 'Only the owner can set this',
                <span className="flex shrink-0 items-center gap-2 text-[13px] text-zinc-400">
                  PKR
                  <input aria-label="Clean-month discount in rupees" inputMode="numeric" value={discountText} disabled={!canEdit || !canEditDiscount} placeholder="Not set" onChange={(event) => setDiscountText(event.target.value.replace(/\D/g, '').slice(0, 6))} className={`${control} w-24 text-right text-yellow-200`} />
                </span>,
              )}
            </div>
          </div>
          <WhatsAppCard form={form} canEdit={canEdit} onToggle={(on) => setForm((current) => ({ ...current, trip_whatsapp: on }))} onOpen={() => onOpenTab('whatsapp')} />
        </section>
      </div>
      {canEdit ? (
        <div className={`${changed ? 'sticky bottom-20 z-30 lg:bottom-4' : ''} flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 ${changed ? 'border-yellow-400/60 bg-zinc-900 shadow-[0_12px_40px_rgba(0,0,0,0.45)]' : 'border-zinc-800 bg-zinc-900/80'}`}>
          <p className="text-[13px] text-zinc-300">{changed ? 'You have changes that aren’t saved yet.' : 'Everything above is saved.'}</p>
          <button type="button" onClick={() => void save()} disabled={saving || !changed || tooLate} aria-busy={saving} className="min-h-11 shrink-0 rounded-lg bg-yellow-400 px-5 text-sm font-semibold text-black disabled:opacity-40">
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      ) : (
        <p className="text-xs text-zinc-400">Only owners and operations staff can change these.</p>
      )}
    </>
  );
}

/** Owner-only: the nightly WhatsApp summary of tomorrow's plan and today's trips. */
export function DailySummaryCard() {
  const [supabase] = useState(() => createClient());
  const [enabled, setEnabled] = useState(false);
  const [phone, setPhone] = useState('');
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>('loading');
  const [saving, setSaving] = useState(false);
  const say = useToaster();

  useEffect(() => {
    void supabase
      .from('admin_private_settings')
      .select('value')
      .eq('key', 'daily_summary')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setState('missing');
          return;
        }
        const value = (data?.value ?? {}) as { enabled?: unknown; phone?: unknown };
        setEnabled(value.enabled === true);
        setPhone(typeof value.phone === 'string' ? value.phone : '');
        setState('ready');
      });
  }, [supabase]);

  const valid = !phone.trim() || normalizePkPhone(phone) !== null;
  const save = async () => {
    setSaving(true);
    const { error } = await supabase
      .from('admin_private_settings')
      .upsert({ key: 'daily_summary', value: { enabled, phone: phone.trim() }, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    setSaving(false);
    if (error) say('error', 'Could not save. Try again.');
    else say('ok', 'Nightly summary saved.');
  };

  return (
    <section className={card} aria-labelledby="summary-settings-title">
      <h2 id="summary-settings-title" className="text-xl font-semibold text-white">
        Nightly summary
      </h2>
      <p className="mt-1 text-sm text-zinc-400">At about 9:30 PM: tomorrow&rsquo;s riders and vans, today&rsquo;s no-shows, and what is waiting on you.</p>
      {state === 'loading' ? (
        <p className="mt-4 text-sm text-zinc-500">Loading…</p>
      ) : state === 'missing' ? (
        <p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">This appears once the latest database update is applied.</p>
      ) : (
        <div className="mt-5 space-y-3">
          <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="mt-0.5 h-5 w-5 accent-yellow-400" />
            <span>
              <span className="block text-sm font-medium text-white">Send me the summary each night</span>
              <span className="block text-xs text-zinc-400">In your inbox here, and as a free phone alert where you turned alerts on (Announcements › Reminders). Also the 8 PM warning and Monday&rsquo;s weekly digest.</span>
            </span>
          </label>
          <label className="block max-w-xs">
            <span className={label}>WhatsApp number (optional, paid)</span>
            <input type="tel" value={phone} maxLength={20} placeholder="03XX XXXXXXX" onChange={(event) => setPhone(event.target.value)} aria-invalid={!valid} className={input} />
          </label>
          {!valid && <p className="text-xs text-red-200">Enter a Pakistani mobile number.</p>}
          <button type="button" onClick={() => void save()} disabled={saving || !valid} aria-busy={saving} className="ee-btn ee-btn-primary">
            Save
          </button>
        </div>
      )}
    </section>
  );
}
