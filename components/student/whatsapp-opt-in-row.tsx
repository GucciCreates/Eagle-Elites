'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { inputClass, Switch } from '@/components/student/ui';
import Icon from '@/components/ui/icons';
import { formatPkPhone, normalizePkPhone } from '@/lib/phone';

type Props = {
  profileId: string;
  phone: string | null | undefined;
  optIn: boolean | null | undefined;
  demo?: boolean;
};

/** Me › Smart trip alerts: WhatsApp messages on or off, and the number they go to. */
export default function WhatsAppOptInRow({
  profileId,
  phone,
  optIn,
  demo,
}: Props) {
  const [supabase] = useState(() => createClient());
  const [enabled, setEnabled] = useState(Boolean(optIn));
  const [number, setNumber] = useState(phone ? formatPkPhone(phone) : '');
  const [editing, setEditing] = useState(!normalizePkPhone(phone));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const save = async (nextEnabled: boolean) => {
    setMessage(null);
    const normalized = normalizePkPhone(number);
    if (nextEnabled && !normalized) {
      setMessage({
        ok: false,
        text: 'Enter a valid Pakistani number, e.g. 0300 1234567.',
      });
      return;
    }
    if (demo) {
      setEnabled(nextEnabled);
      setEditing(!normalized);
      setMessage({ ok: true, text: 'Saved (demo mode).' });
      return;
    }

    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        whatsapp_opt_in: nextEnabled,
        ...(normalized && { phone: `+${normalized}` }),
      })
      .eq('id', profileId);
    setSaving(false);

    if (error) {
      setMessage({
        ok: false,
        text: 'Couldn’t save right now. Please try again later.',
      });
      return;
    }
    setEnabled(nextEnabled);
    if (normalized) {
      setNumber(formatPkPhone(normalized));
      setEditing(false);
    }
    setMessage({
      ok: true,
      text: nextEnabled
        ? 'WhatsApp updates are on.'
        : 'WhatsApp updates are off.',
    });
  };

  return (
    <div className="py-4">
      <div className="flex items-center gap-3.5">
        <Icon name="whatsapp" size={26} className="shrink-0 text-[var(--st-good)]" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15.5px] font-semibold">WhatsApp trip updates</h3>
          {editing ? (
            <p className="mt-0.5 text-[13.5px] text-[var(--st-muted)]">Approval, fees, holidays and van changes.</p>
          ) : (
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 text-[13.5px] text-[var(--st-muted)]">
              <span className="ee-mono">{number}</span>
              <button type="button" onClick={() => setEditing(true)} aria-label="Change WhatsApp number" className="st-press -my-2 min-h-9 font-semibold text-zinc-300 underline underline-offset-4">
                Change
              </button>
            </p>
          )}
        </div>
        <span className="st-switch-good flex">
          <Switch checked={enabled} disabled={saving} label="WhatsApp trip updates" onChange={(value) => void save(value)} />
        </span>
      </div>

      {editing && (
        <div className="mt-3 flex items-end gap-2">
          <label htmlFor="wa-phone" className="min-w-0 flex-1 text-[13px] font-medium text-[var(--st-muted)]">
            WhatsApp number
            <input id="wa-phone" type="tel" inputMode="tel" autoComplete="tel" value={number} onChange={(event) => setNumber(event.target.value)} placeholder="0300 1234567" className={`${inputClass} ee-mono mt-1.5 !rounded-xl`} />
          </label>
          <button type="button" disabled={saving} onClick={() => void save(enabled)} className="st-press min-h-12 shrink-0 rounded-xl border border-[var(--st-line-strong)] bg-[var(--st-raised)] px-4 text-[15px] font-semibold disabled:opacity-60">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}

      {message && (
        <p role="status" className={`mt-3 text-sm ${message.ok ? 'text-[var(--st-good-text)]' : 'text-[var(--st-bad-text)]'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
