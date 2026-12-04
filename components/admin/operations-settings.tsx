'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, formatClock, type OperationsSettings } from '@/lib/settings/operations';
import { normalizePkPhone } from '@/lib/phone';
import { card, input, label } from './ui';
import { Loading } from './kit';

/** Skip cutoff, nightly auto-publish and trip WhatsApp toggles. */
export default function OperationsSettingsCard({ canEdit, canEditDiscount = false }: { canEdit: boolean; canEditDiscount?: boolean }) {
  const [supabase] = useState(() => createClient());
  const [form, setForm] = useState<OperationsSettings>(DEFAULT_OPERATIONS_SETTINGS);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [discountText, setDiscountText] = useState('');

  useEffect(() => {
    void fetchOperationsSettings(supabase).then((settings) => {
      if (settings) {
        setForm(settings);
        setDiscountText(settings.clean_month_discount_pkr ? String(settings.clean_month_discount_pkr) : '');
      }
      else setAvailable(false);
      setLoading(false);
    });
  }, [supabase]);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    const discount = Number(discountText);
    const value: OperationsSettings = { ...form, clean_month_discount_pkr: discountText && discount >= 1 && discount <= 100000 ? Math.round(discount) : null };
    const { error } = await supabase.from('app_settings').upsert({ key: 'operations', value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    setSaving(false);
    setMessage(error ? { tone: 'error', text: 'Could not save. Try again.' } : { tone: 'ok', text: 'Operations settings saved.' });
  };

  const toggle = (key: 'auto_plan' | 'trip_whatsapp', title: string, hint: string) => (
    <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
      <input type="checkbox" checked={form[key]} disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.checked }))} className="mt-0.5 h-5 w-5 accent-yellow-400" />
      <span>
        <span className="block text-sm font-medium text-white">{title}</span>
        <span className="block text-xs text-zinc-400">{hint}</span>
      </span>
    </label>
  );

  const clock = (key: 'pickup_cutoff' | 'return_cutoff' | 'late_return_cutoff' | 'late_return_from', text: string) => (
    <label className="block">
      <span className={label}>{text}</span>
      <input type="time" required value={form[key]} disabled={!canEdit} onChange={(event) => event.target.value && setForm((current) => ({ ...current, [key]: event.target.value.slice(0, 5) }))} className={input} />
    </label>
  );

  return (
    <section className={card} aria-labelledby="ops-settings-title">
      <h2 id="ops-settings-title" className="text-xl font-semibold text-white">Daily operations</h2>
      <p className="mt-1 text-sm text-zinc-400">How tomorrow gets planned and what riders hear from drivers.</p>
      {loading ? (
        <div className="mt-4"><Loading /></div>
      ) : !available ? (
        <p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">These settings appear once the admin-operations database update is applied.</p>
      ) : (
        <div className="mt-5 space-y-3">
          <label className="block max-w-xs">
            <span className={label}>&ldquo;Not riding&rdquo; closes for tomorrow at (Pakistan time)</span>
            <input type="time" value={form.skip_cutoff} disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, skip_cutoff: event.target.value }))} className={input} />
          </label>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <p className="text-sm font-medium text-white">When students can pick their times</p>
            <p className="mt-0.5 text-xs text-zinc-400">Students choose a pickup and a return time for each day they ride, and can change them as often as they like until these times (Pakistan time). No times, no seat.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {clock('pickup_cutoff', 'Tomorrow’s pickup closes today at')}
              {clock('return_cutoff', 'Today’s return closes at')}
              {clock('late_return_from', 'Later returns: from')}
              {clock('late_return_cutoff', '…which close at')}
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Example: returns before {formatClock(form.late_return_from)} close at {formatClock(form.return_cutoff)}; returns from {formatClock(form.late_return_from)} stay open until {formatClock(form.late_return_cutoff)}.
            </p>
            {form.late_return_cutoff < form.return_cutoff && <p className="mt-1 text-xs text-amber-200">Later returns close before the early ones. Check the times.</p>}
          </div>
          {toggle('auto_plan', 'Publish tomorrow’s trips automatically', 'Runs each evening at about 9:30 PM. Trips you set by hand are kept.')}
          {toggle('trip_whatsapp', 'WhatsApp riders when the driver updates a trip', '“On the way”, “arriving” and delay messages. Each message is a paid WhatsApp conversation.')}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <p className="text-sm font-medium text-white">Punctuality and fees</p>
            <p className="mt-0.5 text-xs text-zinc-400">Used for strikes and the clean-month list.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className={label}>Van waits after &ldquo;I&rsquo;m here&rdquo; (minutes)</span>
                <input type="number" min={1} max={15} value={form.wait_minutes} disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, wait_minutes: Math.min(15, Math.max(1, Math.round(Number(event.target.value) || 1))) }))} className={input} />
              </label>
              <label className="block">
                <span className={label}>Fee is on time if paid by day</span>
                <input type="number" min={1} max={28} value={form.fee_due_day} disabled={!canEdit} onChange={(event) => setForm((current) => ({ ...current, fee_due_day: Math.min(28, Math.max(1, Math.round(Number(event.target.value) || 1))) }))} className={input} />
              </label>
              <label className="block">
                <span className={label}>Clean-month discount (PKR)</span>
                <input inputMode="numeric" value={discountText} disabled={!canEdit || !canEditDiscount} placeholder="Not decided yet" onChange={(event) => setDiscountText(event.target.value.replace(/\D/g, '').slice(0, 6))} className={input} />
              </label>
            </div>
            <p className="mt-2 text-xs text-zinc-500">Leave the discount blank until it&rsquo;s decided. Only the owner can set it. It isn&rsquo;t taken off fees automatically.</p>
          </div>
          {canEdit ? (
            <button type="button" onClick={() => void save()} disabled={saving} aria-busy={saving} data-loading={saving ? 'true' : undefined} className="ee-btn ee-btn-primary">
              Save
            </button>
          ) : (
            <p className="text-xs text-zinc-500">Only owners and operations staff can change these.</p>
          )}
          {message && <p role={message.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${message.tone === 'error' ? 'text-red-200' : 'text-emerald-200'}`}>{message.text}</p>}
        </div>
      )}
    </section>
  );
}

/** Owner-only: the nightly WhatsApp summary of tomorrow's plan and today's trips. */
export function DailySummaryCard() {
  const [supabase] = useState(() => createClient());
  const [enabled, setEnabled] = useState(false);
  const [phone, setPhone] = useState('');
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>('loading');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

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

  const valid = !enabled || normalizePkPhone(phone) !== null;
  const save = async () => {
    setSaving(true);
    setMessage(null);
    const { error } = await supabase
      .from('admin_private_settings')
      .upsert({ key: 'daily_summary', value: { enabled, phone: phone.trim() }, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    setSaving(false);
    setMessage(error ? { tone: 'error', text: 'Could not save. Try again.' } : { tone: 'ok', text: 'Saved.' });
  };

  return (
    <section className={card} aria-labelledby="summary-settings-title">
      <h2 id="summary-settings-title" className="text-xl font-semibold text-white">
        Nightly summary on WhatsApp
      </h2>
      <p className="mt-1 text-sm text-zinc-400">At about 9:30 PM: tomorrow&rsquo;s riders and vans, today&rsquo;s no-shows, and what is waiting on you.</p>
      {state === 'loading' ? (
        <div className="mt-4"><Loading /></div>
      ) : state === 'missing' ? (
        <p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-sm text-amber-100">This appears once the latest database update is applied.</p>
      ) : (
        <div className="mt-5 space-y-3">
          <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="mt-0.5 h-5 w-5 accent-yellow-400" />
            <span>
              <span className="block text-sm font-medium text-white">Send me the summary each night</span>
              <span className="block text-xs text-zinc-400">One paid WhatsApp message a night.</span>
            </span>
          </label>
          <label className="block max-w-xs">
            <span className={label}>WhatsApp number</span>
            <input type="tel" value={phone} maxLength={20} placeholder="03XX XXXXXXX" onChange={(event) => setPhone(event.target.value)} aria-invalid={!valid} className={input} />
          </label>
          {!valid && <p className="text-xs text-red-200">Enter a Pakistani mobile number.</p>}
          <button type="button" onClick={() => void save()} disabled={saving || !valid} aria-busy={saving} className="ee-btn ee-btn-primary">
            Save
          </button>
          {message && (
            <p role={message.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${message.tone === 'error' ? 'text-red-200' : 'text-emerald-200'}`}>
              {message.text}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
