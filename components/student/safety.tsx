'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CardHead, GhostButton, inputClass, PrimaryButton, Sheet } from '@/components/student/ui';
import { CONTACTS } from '@/lib/brand';
import type { Point } from '@/lib/live-van';
import { RIDE_AGREEMENT_VERSION, rideRules, type AgreementSettings } from '@/lib/ride-agreement';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

type DriverInfo = {
  first_name: string;
  coaster_number: string | null;
  driving_since: number | null;
  cnic_checked: boolean;
  licence_valid: boolean;
  police_checked: boolean;
  rating: number | null;
  ratings: number;
};

const DEMO_DRIVER: DriverInfo = {
  first_name: 'Imran',
  coaster_number: 'EE-12',
  driving_since: 2009,
  cnic_checked: true,
  licence_valid: true,
  police_checked: true,
  rating: 4.7,
  ratings: 38,
};

/** Me › "Your driver": the office's checks and riders' rating. */
export function DriverCard({ supabase, demo, date, tripId }: { supabase: SupabaseClient; demo: boolean; date: string; /** This ride's own van trip, with runs; null while it has none. */ tripId?: string | null }) {
  const [info, setInfo] = useState<DriverInfo | null>(demo ? DEMO_DRIVER : null);

  useEffect(() => {
    if (demo || tripId === null) return;
    void (tripId ? supabase.rpc('my_run_driver', { p_trip: tripId }) : supabase.rpc('my_driver', { p_date: date })).then(({ data, error }) => {
      const row = !error && Array.isArray(data) ? (data[0] as DriverInfo | undefined) : undefined;
      setInfo(row ?? null);
    });
  }, [date, demo, supabase, tripId]);

  if (!info) return null;
  const year = Number(date.slice(0, 4));
  const checks = [
    { ok: info.cnic_checked, label: 'ID checked' },
    { ok: info.licence_valid, label: 'Licence valid' },
    { ok: info.police_checked, label: 'Police check' },
  ];

  return (
    <section aria-labelledby="driver-title" className="st-card st-rise-3 p-5">
      <CardHead
        id="driver-title"
        title={`Your driver: ${info.first_name}`}
        hint={[
          info.coaster_number ? `Van ${info.coaster_number}` : null,
          info.driving_since ? `Driving ${Math.max(1, year - info.driving_since)} years` : null,
          info.rating !== null ? `★ ${Number(info.rating).toFixed(1)} from ${info.ratings} rides` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      />
      <ul className="flex flex-wrap gap-2">
        {checks.map((check) => (
          <li
            key={check.label}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${check.ok ? 'bg-[var(--st-good-soft)] text-[var(--st-good-text)]' : 'bg-[var(--st-raised)] text-[var(--st-muted)]'}`}
          >
            <Icon name={check.ok ? 'check' : 'clock'} size={15} />
            {check.ok ? check.label : `${check.label}: pending`}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-5 text-[var(--st-muted)]">Checked by the Eagles Elite office.</p>
    </section>
  );
}

const REPORTS = [
  { key: 'harassment', label: 'Harassment or bad behaviour' },
  { key: 'unsafe_driving', label: 'Unsafe driving' },
  { key: 'accident', label: 'Accident' },
  { key: 'other', label: 'Something else' },
] as const;

const currentPosition = () =>
  new Promise<Point | null>((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8_000, maximumAge: 60_000 },
    );
  });

/** Home › "Feel unsafe?": emergency numbers, SOS to the office and private reports. */
export function SafetyCard({ supabase, demo, say }: { supabase: SupabaseClient; demo: boolean; say: Say }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="st-press st-rise-4 flex min-h-14 w-full items-center gap-3 rounded-2xl border border-red-300/25 bg-[var(--st-bad-soft)] px-4 text-left text-[var(--st-bad-text)]"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-600 text-sm font-extrabold text-white">SOS</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold">Safety and SOS</span>
          <span className="block text-xs opacity-90">Emergency help or report a problem privately</span>
        </span>
      </button>
      {open && <SafetySheet supabase={supabase} demo={demo} say={say} onClose={() => setOpen(false)} />}
    </>
  );
}

function SafetySheet({ supabase, demo, say, onClose }: { supabase: SupabaseClient; demo: boolean; say: Say; onClose: () => void }) {
  const [kind, setKind] = useState<(typeof REPORTS)[number]['key'] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'sos' | 'report' | null>(null);
  const [error, setError] = useState('');

  const send = async (type: 'sos' | (typeof REPORTS)[number]['key'], text: string | null) => {
    setError('');
    setBusy(type === 'sos' ? 'sos' : 'report');
    const where = type === 'sos' ? await currentPosition() : null;
    const { error: sendError } = demo
      ? { error: null }
      : await supabase.from('incidents').insert({ kind: type, note: text, latitude: where ? Number(where.lat.toFixed(6)) : null, longitude: where ? Number(where.lng.toFixed(6)) : null });
    setBusy(null);
    if (sendError) {
      setError('Could not send. Please call the office now.');
      return;
    }
    say('ok', type === 'sos' ? 'SOS sent. The office can see it now.' : 'Report sent privately to the office.');
    onClose();
  };

  return (
    <Sheet title="Safety and SOS" subtitle="In danger right now? Call first." onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <a href="tel:15" className="st-press flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-red-600 text-[15px] font-bold text-white">
          <Icon name="phone" size={18} /> Police 15
        </a>
        <a href="tel:1122" className="st-press flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-red-600 text-[15px] font-bold text-white">
          <Icon name="phone" size={18} /> Rescue 1122
        </a>
        <a href={`tel:+${CONTACTS[0].e164}`} className="st-press col-span-2 flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-[var(--st-line-strong)] text-[15px] font-bold">
          <Icon name="phone" size={18} /> Call the office
        </a>
      </div>
      <PrimaryButton className="mt-3" busy={busy === 'sos'} disabled={Boolean(busy)} onClick={() => void send('sos', 'SOS from the student app.')}>
        {busy === 'sos' ? 'Sending…' : 'Send SOS to the office (with my location)'}
      </PrimaryButton>

      <p className="mb-2 mt-6 text-sm font-semibold text-zinc-300">Report a problem privately</p>
      <p className="mb-3 text-xs leading-5 text-[var(--st-muted)]">Only the office sees this. Your driver is never shown your report.</p>
      <div role="radiogroup" aria-label="What happened" className="flex flex-wrap gap-2">
        {REPORTS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="radio"
            aria-checked={kind === item.key}
            onClick={() => setKind(item.key)}
            className={`st-press min-h-10 rounded-full border px-3.5 text-sm font-semibold ${kind === item.key ? 'border-[var(--st-gold)] bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]' : 'border-[var(--st-line-strong)] text-zinc-300'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <label className="mt-3 block text-sm font-semibold text-zinc-300">
        What happened? <span className="font-normal text-[var(--st-muted)]">(optional)</span>
        <textarea value={note} maxLength={1000} rows={3} onChange={(event) => setNote(event.target.value)} className={`${inputClass} mt-2 py-3`} />
      </label>
      {error && <p className="mt-3 text-sm font-semibold text-[var(--st-bad-text)]">{error}</p>}
      <GhostButton className="mt-3 w-full" disabled={!kind || Boolean(busy)} onClick={() => kind && void send(kind, note.trim() || null)}>
        {busy === 'report' ? 'Sending…' : 'Send report'}
      </GhostButton>
    </Sheet>
  );
}

/** Whether this student still has to accept the current ride rules. */
export function useAgreementNeeded(supabase: SupabaseClient, demo: boolean, studentId: string | null) {
  const [needed, setNeeded] = useState(false);
  useEffect(() => {
    if (demo || !studentId) return;
    void supabase
      .from('ride_agreements')
      .select('version')
      .eq('student_id', studentId)
      .eq('version', RIDE_AGREEMENT_VERSION)
      .maybeSingle()
      .then(({ data, error }) => setNeeded(!error && !data));
  }, [demo, studentId, supabase]);
  return { needed, accept: () => setNeeded(false) };
}

/** Me › ride rules: shown until the student accepts the current version. */
export function AgreementCard({ supabase, studentId, settings, onAccepted, say }: { supabase: SupabaseClient; studentId: string; settings: AgreementSettings; onAccepted: () => void; say: Say }) {
  const [busy, setBusy] = useState(false);
  const rules = rideRules(settings);

  return (
    <section aria-labelledby="rules-title" className="st-card st-rise-2 p-5 sm:p-6">
      <CardHead id="rules-title" title="Our ride rules" hint="Please read and accept them once." />
      <ol className="space-y-3">
        {rules.map((rule, index) => (
          <li key={rule.title} className="flex gap-3">
            <span className="ee-mono grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--st-raised)] text-sm font-bold text-[var(--st-gold-text)]">{index + 1}</span>
            <p className="min-w-0 text-sm leading-6 text-zinc-300">
              <span className="block font-semibold text-white">{rule.title}</span>
              {rule.text}
            </p>
          </li>
        ))}
      </ol>
      <PrimaryButton
        className="mt-4"
        busy={busy}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const { error } = await supabase.from('ride_agreements').insert({ student_id: studentId, version: RIDE_AGREEMENT_VERSION });
          setBusy(false);
          if (error && error.code !== '23505') {
            say('error', 'Could not save. Please try again.');
            return;
          }
          onAccepted();
          say('ok', 'Thanks. Rules accepted.');
        }}
      >
        I agree
      </PrimaryButton>
    </section>
  );
}

/** Asked once, on top of Me, of riders who joined before sign-up had it. */
export function GenderCard({ supabase, demo, studentId, onSaved, say }: { supabase: SupabaseClient; demo: boolean; studentId: string; onSaved: (gender: 'female' | 'male') => void; say: Say }) {
  const [busy, setBusy] = useState(false);
  const choose = async (gender: 'female' | 'male') => {
    setBusy(true);
    const { error } = demo ? { error: null } : await supabase.from('profiles').update({ gender }).eq('id', studentId);
    setBusy(false);
    if (error) return say('error', 'Could not save. Please try again.');
    onSaved(gender);
    say('ok', 'Thanks, saved');
  };
  return (
    <section aria-labelledby="gender-title" className="st-card st-rise-2 p-4">
      <h2 id="gender-title" className="text-[16px] font-semibold">One quick question: are you…</h2>
      <p className="mt-0.5 text-[13.5px] text-[var(--st-muted)]">Helps your driver with seating.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {(['female', 'male'] as const).map((gender) => (
          <GhostButton key={gender} disabled={busy} onClick={() => void choose(gender)}>{gender === 'female' ? 'Female' : 'Male'}</GhostButton>
        ))}
      </div>
    </section>
  );
}
