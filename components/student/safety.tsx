'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { CardHead, GhostButton, inputClass, PrimaryButton, Sheet } from '@/components/student/ui';
import { CONTACTS } from '@/lib/brand';
import { distanceKm, etaMinutes, freshness, leaveAdvice, osmEmbed, osmLink, type Point } from '@/lib/live-van';
import { RIDE_AGREEMENT_VERSION, rideRules, type AgreementSettings } from '@/lib/ride-agreement';

type Say = (tone: 'ok' | 'warn' | 'error', text: string) => void;

const WALK_KEY = 'ee:walk-minutes';
const readWalk = () => {
  try {
    const value = Number(localStorage.getItem(WALK_KEY));
    return Number.isInteger(value) && value >= 0 && value <= 30 ? value : 5;
  } catch {
    return 5;
  }
};

const TONE = {
  bad: 'border-red-300/30 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
  gold: 'border-yellow-300/25 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  muted: 'border-[var(--st-line)] bg-[var(--st-raised)] text-zinc-200',
} as const;

type VanRow = { latitude: number; longitude: number; speed_kmh: number | null; updated_at: string };

/**
 * Home › "Where's my van": the van on a map, how far it is from the stop and
 * when to leave. Only while the driver's trip is running and sharing.
 */
export function LiveVanCard({
  supabase,
  demo,
  driverId,
  stopId,
  morning,
}: {
  supabase: SupabaseClient;
  demo: boolean;
  driverId: string | null;
  stopId: string | null;
  /** Distance and "leave now" only make sense before the morning pickup. */
  morning: boolean;
}) {
  const [van, setVan] = useState<VanRow | null>(
    demo ? { latitude: 33.6702, longitude: 73.0322, speed_kmh: 28, updated_at: new Date().toISOString() } : null,
  );
  const [stop, setStop] = useState<Point | null>(demo ? { lat: 33.6844, lng: 73.0479 } : null);
  const [walk, setWalk] = useState(5);
  const [now, setNow] = useState(() => Date.now());
  const [notify, setNotify] = useState(false);
  const alerted = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWalk(readWalk());
      setNotify(typeof Notification !== 'undefined' && Notification.permission === 'granted');
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (demo || !stopId) return;
    void supabase
      .from('pickup_points')
      .select('latitude, longitude')
      .eq('id', stopId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!error && data?.latitude != null && data?.longitude != null) setStop({ lat: Number(data.latitude), lng: Number(data.longitude) });
      });
  }, [demo, stopId, supabase]);

  useEffect(() => {
    if (demo || !driverId) return;
    let cancelled = false;
    const load = () =>
      void supabase
        .from('van_locations')
        .select('latitude, longitude, speed_kmh, updated_at')
        .eq('driver_id', driverId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (cancelled) return;
          setVan(error || !data ? null : { ...(data as VanRow), latitude: Number(data.latitude), longitude: Number(data.longitude) });
          setNow(Date.now());
        });
    load();
    const timer = window.setInterval(load, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [demo, driverId, supabase]);

  const point = van ? { lat: van.latitude, lng: van.longitude } : null;
  const eta = point && stop && morning ? etaMinutes(distanceKm(point, stop), van?.speed_kmh) : null;
  const advice = eta !== null ? leaveAdvice(eta, walk) : null;
  const fresh = van ? freshness(van.updated_at, now) : null;

  useEffect(() => {
    if (!advice?.alert || alerted.current) return;
    alerted.current = true;
    try {
      navigator.vibrate?.([200, 100, 200]);
      if (notify) new Notification('Leave now for your stop', { body: advice.text, tag: 'ee-leave-now' });
    } catch {
      /* not supported */
    }
  }, [advice, notify]);

  if (!point) return null;

  const changeWalk = (value: number) => {
    setWalk(value);
    try {
      localStorage.setItem(WALK_KEY, String(value));
    } catch {
      /* storage blocked */
    }
  };

  return (
    <section aria-labelledby="van-title" className="st-card st-rise-2 overflow-hidden">
      <div className="p-5 pb-3">
        <CardHead
          id="van-title"
          title="Where’s my van"
          hint={fresh ? (fresh.stale ? `Last seen ${fresh.label}. The driver may have no signal.` : `Updated ${fresh.label}`) : undefined}
          action={
            <a href={osmLink(point)} target="_blank" rel="noopener noreferrer" className="st-press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--st-line-strong)] px-3 text-sm font-semibold">
              <Icon name="pin" size={15} /> Open map
            </a>
          }
        />
        {advice && (
          <div role="status" className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${TONE[advice.tone]}`}>
            <Icon name={advice.alert ? 'flag' : 'clock'} size={20} className="shrink-0" />
            <p className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold">{advice.title}</span>
              <span className="block text-sm opacity-90">{advice.text}</span>
            </p>
          </div>
        )}
        {morning && !stop && <p className="text-sm text-[var(--st-muted)]">Your stop isn’t on the map yet, so we can’t tell how far the van is. The office is adding stops.</p>}
      </div>
      <iframe
        title="Map showing your van"
        src={osmEmbed(point, stop)}
        loading="lazy"
        className="block h-56 w-full border-0 bg-[var(--st-raised)]"
        referrerPolicy="no-referrer"
      />
      {morning && stop && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm text-[var(--st-muted)]">
          <label className="flex items-center gap-2">
            Walk to my stop
            <select value={walk} onChange={(event) => changeWalk(Number(event.target.value))} className="min-h-9 rounded-xl border border-[var(--st-line-strong)] bg-[var(--st-raised)] px-2 text-zinc-100">
              {[0, 2, 5, 8, 10, 15, 20].map((value) => (
                <option key={value} value={value}>
                  {value} min
                </option>
              ))}
            </select>
          </label>
          {typeof Notification !== 'undefined' && !notify && (
            <button
              type="button"
              onClick={async () => setNotify((await Notification.requestPermission()) === 'granted')}
              className="st-press font-semibold text-[var(--st-gold-text)] underline underline-offset-4"
            >
              Alert me when to leave
            </button>
          )}
        </div>
      )}
    </section>
  );
}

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

/** Home › "Your driver": the office's checks and riders' rating. */
export function DriverCard({ supabase, demo, date }: { supabase: SupabaseClient; demo: boolean; date: string }) {
  const [info, setInfo] = useState<DriverInfo | null>(demo ? DEMO_DRIVER : null);

  useEffect(() => {
    if (demo) return;
    void supabase.rpc('my_driver', { p_date: date }).then(({ data, error }) => {
      const row = !error && Array.isArray(data) ? (data[0] as DriverInfo | undefined) : undefined;
      setInfo(row ?? null);
    });
  }, [date, demo, supabase]);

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
      <p className="mt-3 text-xs leading-5 text-[var(--st-muted)]">Checked by the Eagle Elites office.</p>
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
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-500 text-sm font-extrabold text-white">SOS</span>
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
        <a href="tel:15" className="st-press flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-red-500 text-[15px] font-bold text-white">
          <Icon name="phone" size={18} /> Police 15
        </a>
        <a href="tel:1122" className="st-press flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-red-500 text-[15px] font-bold text-white">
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

/** Home › ride rules: shown until the student accepts the current version. */
export function AgreementCard({ supabase, demo, studentId, settings, say }: { supabase: SupabaseClient; demo: boolean; studentId: string; settings: AgreementSettings; say: Say }) {
  const [needed, setNeeded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (demo) return;
    void supabase
      .from('ride_agreements')
      .select('version')
      .eq('student_id', studentId)
      .eq('version', RIDE_AGREEMENT_VERSION)
      .maybeSingle()
      .then(({ data, error }) => setNeeded(!error && !data));
  }, [demo, studentId, supabase]);

  if (!needed) return null;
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
          setNeeded(false);
          say('ok', 'Thanks. Rules accepted.');
        }}
      >
        I agree
      </PrimaryButton>
    </section>
  );
}
