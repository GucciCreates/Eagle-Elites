'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import StudentPhoto from '@/components/ui/student-photo';
import { CHECK_ITEMS, Sheet } from '@/components/driver/kit';
import { fetchShifts } from '@/components/driver/use-driver-day';
import { paddedTime } from '@/lib/dashboard/student';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { isOfflineError } from '@/lib/driver/api';
import { headcount, ridingCount, shiftTitle, type Shift, type VanCheck } from '@/lib/driver/trip-flow';
import { compressImage, uploadPath } from '@/lib/upload/compress';
import type { ProblemType } from '@/lib/ops/trip-messages';
import { formatPkr } from '@/lib/money';

const missing = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');
const NOT_READY = 'This needs the latest database update. Please tell the office.';

const PROBLEMS: { type: ProblemType; label: string; icon: IconName }[] = [
  { type: 'traffic', label: 'Stuck in traffic', icon: 'clock' },
  { type: 'breakdown', label: 'Van problem', icon: 'wrench' },
  { type: 'accident', label: 'Accident', icon: 'alert' },
  { type: 'other', label: 'Something else', icon: 'chat' },
];

/** Problem report: one tap tells the office and, during a trip, the students. */
export function ProblemSheet({ onSend, onClose, officeOnly = false }: { onSend: (type: ProblemType) => Promise<void>; onClose: () => void; officeOnly?: boolean }) {
  const [sending, setSending] = useState<ProblemType | null>(null);
  return (
    <Sheet title="What happened?" onClose={onClose}>
      <p className="-mt-2 mb-4 text-base text-[var(--d-muted)]">{officeOnly ? 'Only the office is told.' : 'The office and your students are told.'}</p>
      <div className="mb-4 grid grid-cols-2 gap-2.5">
        <a href="tel:1122" className="d-press flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-red-600 text-lg font-bold text-white">
          <Icon name="phone" size={20} /> Rescue 1122
        </a>
        <a href="tel:15" className="d-press flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-[var(--d-line)] text-lg font-bold">
          <Icon name="phone" size={20} /> Police 15
        </a>
      </div>
      <div className="grid gap-2.5">
        {PROBLEMS.map((problem) => (
          <button
            key={problem.type}
            type="button"
            disabled={Boolean(sending)}
            onClick={async () => {
              setSending(problem.type);
              await onSend(problem.type);
              setSending(null);
            }}
            className="d-press flex min-h-[72px] items-center gap-4 rounded-[20px] border border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-left text-xl font-bold disabled:opacity-60"
          >
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--d-bad-soft)] text-[var(--d-bad-text)]">
              <Icon name={problem.icon} size={26} />
            </span>
            {sending === problem.type ? 'Sending…' : problem.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** Fuel or repair: amount and a photo of the receipt. */
export function FuelSheet({
  supabase,
  driverId,
  coasterId,
  onSaved,
  onClose,
}: {
  supabase: SupabaseClient;
  driverId: string;
  coasterId: string | null;
  onSaved: (text: string) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<'fuel' | 'repair'>('fuel');
  const [amount, setAmount] = useState('');
  const [litres, setLitres] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const pickPhoto = (file: File | null) => {
    setPhoto(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  };

  const rupees = Number(amount);
  const valid = Number.isInteger(rupees) && rupees > 0 && rupees <= 5_000_000;

  const save = async () => {
    if (!valid) {
      setError('Write the amount in rupees.');
      return;
    }
    setSaving(true);
    setError('');
    let receiptPath: string | null = null;
    if (photo) {
      const file = await compressImage(photo);
      const path = uploadPath(driverId, kind, file);
      const { error: uploadError } = await supabase.storage.from('expense-receipts').upload(path, file, { contentType: file.type });
      if (uploadError) {
        setSaving(false);
        setError(/bucket not found/i.test(uploadError.message) ? NOT_READY : 'Photo did not upload. Check signal and try again.');
        return;
      }
      receiptPath = path;
    }
    const litresValue = kind === 'fuel' && litres ? Number(litres) : null;
    const { error: insertError } = await supabase.from('vehicle_expenses').insert({
      driver_id: driverId,
      recorded_by: driverId,
      coaster_id: coasterId,
      expense_date: getPakistanDate(),
      kind,
      amount_pkr: rupees,
      litres: litresValue && litresValue > 0 && litresValue <= 1000 ? litresValue : null,
      receipt_path: receiptPath,
    });
    setSaving(false);
    if (insertError) {
      setError(missing(insertError.message) ? NOT_READY : 'Could not save. Check signal and try again.');
      return;
    }
    onSaved(`${kind === 'fuel' ? 'Fuel' : 'Repair'} ${formatPkr(rupees)} sent to the office`);
  };

  return (
    <Sheet title={kind === 'fuel' ? 'Add fuel' : 'Add repair'} onClose={onClose}>
      <div role="group" aria-label="Type" className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-[var(--d-raised)] p-1">
        {(['fuel', 'repair'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
            className={`d-press flex min-h-12 items-center justify-center gap-2 rounded-xl text-lg font-bold ${kind === value ? 'bg-[var(--d-gold)] text-[#06080c]' : 'text-[var(--d-muted)]'}`}
          >
            <Icon name={value === 'fuel' ? 'fuel' : 'wrench'} size={20} />
            {value === 'fuel' ? 'Fuel' : 'Repair'}
          </button>
        ))}
      </div>

      <label className="block text-base font-bold">
        Amount (PKR)
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={amount}
          onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 7))}
          placeholder="5000"
          className="ee-mono mt-2 block min-h-16 w-full rounded-2xl border border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-3xl outline-none focus:border-[var(--d-gold)]"
        />
      </label>

      {kind === 'fuel' && (
        <label className="mt-4 block text-base font-bold">
          Litres <span className="font-normal text-[var(--d-muted)]">(if you know)</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={litres}
            onChange={(event) => setLitres(event.target.value.replace(/[^\d.]/g, '').slice(0, 6))}
            placeholder="20"
            className="ee-mono mt-2 block min-h-14 w-full rounded-2xl border border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-2xl outline-none focus:border-[var(--d-gold)]"
          />
        </label>
      )}

      <label className="d-press mt-4 flex min-h-20 cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-[var(--d-line)] px-4">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview of the photo just taken
          <img src={preview} alt="Receipt photo" className="h-14 w-14 rounded-lg object-cover" />
        ) : (
          <Icon name="camera" size={30} className="text-[var(--d-gold-text)]" />
        )}
        <span className="text-lg font-bold">{photo ? 'Photo added · change' : 'Photo of receipt'}</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(event) => pickPhoto(event.target.files?.[0] ?? null)}
        />
      </label>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-[var(--d-bad-soft)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || !amount}
        className="d-main d-press mt-5 min-h-[58px] w-full rounded-full text-lg font-bold disabled:opacity-45"
      >
        {saving ? 'Sending…' : 'Send to office'}
      </button>
    </Sheet>
  );
}

type Leave = { id: string; start_date: string; end_date: string; status: 'pending' | 'approved' | 'declined' };

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** Ask for days off, and see earlier requests. */
export function LeaveSheet({
  supabase,
  driverId,
  onSaved,
  onClose,
}: {
  supabase: SupabaseClient;
  driverId: string;
  onSaved: (text: string) => void;
  onClose: () => void;
}) {
  const today = getPakistanDate();
  const [start, setStart] = useState(addDays(today, 1));
  const [days, setDays] = useState(1);
  const [reason, setReason] = useState('');
  const [list, setList] = useState<Leave[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void supabase
      .from('driver_leave_requests')
      .select('id, start_date, end_date, status')
      .eq('driver_id', driverId)
      .gte('end_date', today)
      .order('start_date')
      .then(({ data, error: loadError }) => {
        if (loadError) setError(missing(loadError.message) ? NOT_READY : '');
        setList((data ?? []) as Leave[]);
      });
  }, [supabase, driverId, today]);

  const quick = [
    { label: 'Tomorrow', date: addDays(today, 1) },
    { label: dayLabel(addDays(today, 2)), date: addDays(today, 2) },
    { label: dayLabel(addDays(today, 3)), date: addDays(today, 3) },
  ];

  const save = async () => {
    setSaving(true);
    setError('');
    const { error: insertError } = await supabase.from('driver_leave_requests').insert({
      driver_id: driverId,
      start_date: start,
      end_date: addDays(start, days - 1),
      reason: reason.trim() || null,
    });
    setSaving(false);
    if (insertError) {
      setError(missing(insertError.message) ? NOT_READY : 'Could not send. Check signal and try again.');
      return;
    }
    onSaved('Day off request sent. The office will reply.');
  };

  const statusText = { pending: 'Waiting', approved: 'Approved', declined: 'Not approved' } as const;
  const statusTone = { pending: 'text-[var(--d-gold-text)]', approved: 'text-[var(--d-good-text)]', declined: 'text-[var(--d-bad-text)]' } as const;

  return (
    <Sheet title="Ask for a day off" onClose={onClose}>
      <p className="mb-2 text-base font-bold">From</p>
      <div className="grid grid-cols-3 gap-2">
        {quick.map((option) => (
          <button
            key={option.date}
            type="button"
            aria-pressed={start === option.date}
            onClick={() => setStart(option.date)}
            className={`d-press min-h-14 rounded-2xl border text-base font-bold ${start === option.date ? 'border-[var(--d-gold)] bg-[var(--d-gold-soft)]' : 'border-[var(--d-line)]'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="mt-2 flex min-h-12 items-center justify-between gap-3 text-base text-[var(--d-muted)]">
        Other date
        <input
          type="date"
          min={addDays(today, 0)}
          value={start}
          onChange={(event) => event.target.value && setStart(event.target.value)}
          className="min-h-12 rounded-xl border border-[var(--d-line)] bg-[var(--d-bg)] px-3 text-base text-[var(--d-ink)]"
        />
      </label>

      <p className="mb-2 mt-4 text-base font-bold">How many days?</p>
      <div className="flex items-center gap-3">
        <button type="button" aria-label="One day less" onClick={() => setDays((d) => Math.max(1, d - 1))} className="d-press grid h-14 w-14 place-items-center rounded-2xl border border-[var(--d-line)] text-3xl font-bold">
          −
        </button>
        <span className="ee-mono min-w-16 text-center text-3xl font-semibold" aria-live="polite">{days}</span>
        <button type="button" aria-label="One day more" onClick={() => setDays((d) => Math.min(14, d + 1))} className="d-press grid h-14 w-14 place-items-center rounded-2xl border border-[var(--d-line)] text-3xl font-bold">
          +
        </button>
        <span className="text-base text-[var(--d-muted)]">{days > 1 ? `until ${dayLabel(addDays(start, days - 1))}` : dayLabel(start)}</span>
      </div>

      <label className="mt-4 block text-base font-bold">
        Reason <span className="font-normal text-[var(--d-muted)]">(optional)</span>
        <input
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Family, health…"
          className="mt-2 block min-h-14 w-full rounded-2xl border border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-lg outline-none focus:border-[var(--d-gold)]"
        />
      </label>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-[var(--d-bad-soft)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        className="d-main d-press mt-5 min-h-[58px] w-full rounded-full text-lg font-bold disabled:opacity-45"
      >
        {saving ? 'Sending…' : 'Send request'}
      </button>

      {list && list.length > 0 && (
        <section className="mt-6">
          <h3 className="mb-1 text-sm font-bold uppercase tracking-[0.08em] text-[var(--d-muted)]">Your requests</h3>
          <ul>
            {list.map((leave) => (
              <li key={leave.id} className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--d-line)] text-base">
                <span>
                  {dayLabel(leave.start_date)}
                  {leave.end_date !== leave.start_date ? ` – ${dayLabel(leave.end_date)}` : ''}
                </span>
                <span className={`font-bold ${statusTone[leave.status]}`}>{statusText[leave.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}

/** Tomorrow's shifts, so the driver can plan the route the night before. */
export function TomorrowSheet({ supabase, driverId, onClose }: { supabase: SupabaseClient; driverId: string; onClose: () => void }) {
  const [shifts, setShifts] = useState<Shift[] | 'failed' | null>(null);
  const tomorrow = addDays(getPakistanDate(), 1);

  useEffect(() => {
    let off = false;
    void fetchShifts(supabase, driverId, tomorrow).then((result) => !off && setShifts(result.error ? 'failed' : result.shifts));
    return () => {
      off = true;
    };
  }, [supabase, driverId, tomorrow]);

  return (
    <Sheet title={`Tomorrow · ${dayLabel(tomorrow)}`} onClose={onClose}>
      {shifts === null ? (
        <p className="py-8 text-center text-lg text-[var(--d-muted)]">Loading…</p>
      ) : shifts === 'failed' ? (
        <p className="py-8 text-center text-lg text-[var(--d-muted)]">Could not load tomorrow. Try again when you have signal.</p>
      ) : shifts.length === 0 ? (
        <p className="py-8 text-center text-lg text-[var(--d-muted)]">No shifts planned yet. The plan is sent in the evening.</p>
      ) : (
        <ol className="grid gap-3">
          {shifts.map((shift) => (
            <li key={shift.id} className="rounded-2xl border border-[var(--d-line)] px-4 pb-1 pt-3.5">
              <p className="flex items-baseline justify-between gap-3">
                <span className="ee-mono text-[19px] font-semibold">{shift.startsAt ? paddedTime(shift.startsAt) : 'Time not set'}</span>
                <span className="text-[15px] font-semibold text-[var(--d-gold-text)]">{ridingCount(shift)} riders</span>
              </p>
              <p className="mb-1 mt-1 text-[17px] font-semibold leading-snug">{shift.name}</p>
              <StopPreview shift={shift} />
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}

/** Every place on the route, in driving order, with its headcount. */
function StopPreview({ shift }: { shift: Shift }) {
  return (
    <ol aria-label={`Stops: ${shiftTitle(shift)}`} className="divide-y divide-[var(--d-hair)]">
      {shift.places.map((place) => {
        const people = headcount(shift, place);
        return (
          <li key={place.key} className={`flex min-h-12 items-center gap-3 py-2 text-[16px] ${people ? '' : 'text-[var(--d-muted)]'}`}>
            <Icon name={place.kind === 'campus' ? 'flag' : 'pin'} size={18} className={people ? 'shrink-0 text-[var(--d-gold-text)]' : 'shrink-0'} />
            <span className="min-w-0 flex-1 font-medium leading-snug">{place.name}</span>
            <span className="shrink-0 text-right text-[15px]">
              {people ? `${people} rider${people === 1 ? '' : 's'}` : 'Skip'}
              {place.time && <span className="ee-mono block text-[14px] text-[var(--d-muted)]">{paddedTime(place.time)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** What's wrong with the van. Brakes and tyres hold it until the office clears it. */
export function DefectSheet({ check, holds, onSave, onClose }: { check: VanCheck | null; holds: boolean; onSave: (check: VanCheck) => void; onClose: () => void }) {
  const [bad, setBad] = useState<Set<string>>(() => new Set(check ? CHECK_ITEMS.filter((item) => !check[item.key]).map((item) => item.key) : []));
  const had = check ? CHECK_ITEMS.some((item) => !check[item.key]) : false;
  const stops = bad.has('brakes_ok') || bad.has('tyres_ok');
  return (
    <Sheet title="What is broken?" onClose={onClose}>
      <p className="-mt-2 mb-4 text-base text-[var(--d-muted)]">Tap every part that is not OK.</p>
      <div className="grid grid-cols-2 gap-2.5">
        {CHECK_ITEMS.map((item, index) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={bad.has(item.key)}
            onClick={() =>
              setBad((old) => {
                const next = new Set(old);
                if (!next.delete(item.key)) next.add(item.key);
                return next;
              })
            }
            className={`d-press flex min-h-[72px] items-center gap-3 rounded-2xl border px-4 text-left text-lg font-semibold ${bad.has(item.key) ? 'border-[var(--d-bad-line)] bg-[var(--d-bad-soft)] text-[var(--d-bad-text)]' : 'border-[var(--d-line)]'} ${index === CHECK_ITEMS.length - 1 ? 'col-span-2' : ''}`}
          >
            <Icon name={item.icon} size={28} className={bad.has(item.key) ? '' : 'text-[var(--d-muted)]'} />
            {item.label}
            {bad.has(item.key) && <Icon name="alert" size={22} className="ml-auto" />}
          </button>
        ))}
      </div>
      {stops && holds && (
        <p role="status" className="mt-4 flex items-start gap-2.5 rounded-xl bg-[var(--d-bad-soft)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
          <Icon name="alert" size={22} className="shrink-0" /> The van can’t start a shift until the office clears it.
        </p>
      )}
      <button
        type="button"
        disabled={!bad.size && !had}
        onClick={() => onSave(Object.fromEntries(CHECK_ITEMS.map((item) => [item.key, !bad.has(item.key)])) as unknown as VanCheck)}
        className={`d-press mt-5 min-h-[58px] w-full rounded-full text-lg font-bold disabled:opacity-45 ${bad.size || !had ? 'bg-[var(--d-bad-fill)] text-white' : 'bg-[var(--d-good)] text-[var(--d-good-ink)]'}`}
      >
        {bad.size || !had ? 'Tell the office' : 'All fixed, van is OK'}
      </button>
    </Sheet>
  );
}

type Found = { student_id: string; full_name: string; gender?: string | null; photo_path?: string | null; campus: string | null; stop_name: string | null; state: 'here' | 'off' | 'other' | 'wait' | 'none'; coaster_number: string | null; van_time: string | null };

/**
 * A student at the door who isn't on the list: which van is theirs. Nobody is
 * added to another van here. Needs signal: the search runs on the server.
 */
export function FindVanSheet({ supabase, shift, officeTel, onAdded, onClose }: { supabase: SupabaseClient; shift: Shift; officeTel: string; onAdded: (name: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ word: string; rows: Found[] | null; error: string }>({ word: '', rows: null, error: '' });
  const [saving, setSaving] = useState(false);
  const word = query.trim();
  const searching = word.length >= 3 && result.word !== word;
  const rows = word.length >= 3 && result.word === word ? result.rows : null;
  const error = word.length >= 3 && result.word === word ? result.error : '';

  useEffect(() => {
    if (word.length < 3) return;
    let off = false;
    const timer = window.setTimeout(() => {
      void supabase.rpc('find_their_van', { p_trip: shift.id, p_query: word }).then(({ data, error: failed }) => {
        if (off) return;
        setResult({
          word,
          error: failed ? (isOfflineError(failed.message) ? 'No signal. Try again in a moment.' : missing(failed.message) ? NOT_READY : 'Search did not work. Call the office.') : '',
          rows: failed ? null : ((data ?? []) as Found[]),
        });
      });
    }, 350);
    return () => {
      off = true;
      window.clearTimeout(timer);
    };
  }, [shift.id, supabase, word]);

  const putBack = async (student: Found) => {
    setSaving(true);
    setResult((prev) => ({ ...prev, error: '' }));
    const { error: failed } = await supabase.rpc('add_walk_on', { p_trip: shift.id, p_student: student.student_id, p_point: null, p_at: new Date().toISOString() });
    setSaving(false);
    if (failed) setResult({ word, rows, error: isOfflineError(failed.message) ? 'No signal. Not saved yet: try again.' : failed.message });
    else onAdded(student.full_name);
  };

  return (
    <Sheet title="Find their van" onClose={onClose}>
      <label className="block text-base font-bold">
        Student’s name
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          autoCorrect="off"
          placeholder="First 3 letters or more"
          className="mt-2 block min-h-12 w-full rounded-xl border border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-[17px] outline-none focus:border-[var(--d-gold)]"
        />
      </label>
      <ul aria-label="Students found" className="mt-4 grid gap-2.5">
        {word.length >= 3 &&
          (rows ?? []).map((row) => (
            <li key={row.student_id} className={`rounded-2xl border px-3.5 py-3 ${row.state === 'other' ? 'border-[1.5px] border-[var(--d-gold)] bg-[var(--d-gold-soft)]' : 'border-[var(--d-line)]'}`}>
              <div className="flex items-center gap-3">
                <StudentPhoto name={row.full_name} path={row.photo_path} size="md" rounded={row.photo_path ? 'portrait' : 'circle'} />
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold leading-tight">{row.full_name}</p>
                  <p className="text-[15px] leading-snug text-[var(--d-muted)]">{[row.campus, row.stop_name].filter(Boolean).join(' · ') || 'Campus not set'}</p>
                </div>
              </div>
              {row.state === 'other' ? (
                <p className="mt-2 text-[16px]">
                  Rides in <b className="ee-mono ml-1 text-[26px] font-bold leading-none text-[var(--d-gold-text)]">{row.coaster_number ?? 'another van'}</b>
                  {row.van_time && <span className="text-[var(--d-muted)]"> · {paddedTime(row.van_time)}</span>}
                </p>
              ) : row.state === 'here' ? (
                <p className="mt-2 flex items-center gap-2 text-[16px] font-bold text-[var(--d-good-text)]"><Icon name="check" size={18} strokeWidth={2.5} /> On your list</p>
              ) : row.state === 'off' ? (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-[15.5px]">On your list, but said they’re not riding.</p>
                  <button type="button" disabled={saving} onClick={() => void putBack(row)} className="d-press min-h-12 shrink-0 rounded-full bg-[var(--d-good)] px-4 text-[15.5px] font-bold text-[var(--d-good-ink)] disabled:opacity-60">They came</button>
                </div>
              ) : (
                <p className="mt-2 text-[15.5px] font-semibold text-[var(--d-bad-text)]">{row.state === 'wait' ? 'Booked, but has no van yet.' : 'No ride booked for this trip.'} Call the office.</p>
              )}
            </li>
          ))}
      </ul>
      {word.length >= 3 && searching && !error && <p className="py-4 text-center text-base text-[var(--d-muted)]">Searching…</p>}
      {word.length >= 3 && !searching && rows?.length === 0 && !error && <p className="py-4 text-center text-base text-[var(--d-muted)]">No active student with that name.</p>}
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-[var(--d-bad-soft)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
          {error}
        </p>
      )}
      <a href={officeTel} className="d-press mt-5 flex min-h-14 items-center justify-center gap-2 rounded-full border border-[var(--d-line)] text-[17px] font-semibold">
        <Icon name="phone" size={19} /> Call the office
      </a>
    </Sheet>
  );
}

/** Before leaving the last pickup: the students inside against the list. */
export function CountSheet({ expected, onSave, onNames, onClose }: { expected: number; onSave: (count: number) => void; onNames: () => void; onClose: () => void }) {
  const [count, setCount] = useState(expected);
  const off = count - expected;
  const step = (by: number) => setCount((old) => Math.min(99, Math.max(0, old + by)));
  const round = 'd-press grid h-16 w-16 shrink-0 place-items-center rounded-full border border-[var(--d-line)] text-3xl font-bold';
  return (
    <Sheet title="Count the students inside" onClose={onClose}>
      <p className="-mt-2 text-[17px] text-[var(--d-muted)]">Your list says <b className="text-[var(--d-ink)]">{expected}</b>. How many are in the van?</p>
      <div className="my-5 flex items-center justify-center gap-6">
        <button type="button" aria-label="One less" onClick={() => step(-1)} className={round}>−</button>
        <output aria-live="polite" aria-label="Students inside" className="ee-mono min-w-24 text-center text-[64px] font-bold leading-none">{count}</output>
        <button type="button" aria-label="One more" onClick={() => step(1)} className={round}>+</button>
      </div>
      {off !== 0 && (
        <p role="alert" className="mb-4 rounded-2xl bg-[var(--d-bad-soft)] px-4 py-3 text-[16px] font-semibold text-[var(--d-bad-text)]">
          {off > 0 ? `${off} more than your list. Someone may be in the wrong van: check the names.` : `${-off} fewer than your list. Someone is missing: mark them absent, or wait.`}
        </p>
      )}
      <div className="grid gap-2.5">
        {off !== 0 && <button type="button" onClick={onNames} className="d-main d-press min-h-14 rounded-full text-[17px] font-bold text-[#06080c]">Check the names</button>}
        <button type="button" onClick={() => onSave(count)} className={`d-press min-h-14 rounded-full text-[17px] font-bold ${off ? 'border border-[var(--d-line)]' : 'd-main text-[#06080c]'}`}>{off ? `Leave with ${count} anyway` : `${count} inside, leave`}</button>
      </div>
    </Sheet>
  );
}

export type DriverInboxItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

/** Driver's personal inbox: leave decisions, van check reminders and tomorrow's shifts. */
export function InboxSheet({
  supabase,
  items,
  onRead,
  onClose,
}: {
  supabase: SupabaseClient;
  items: DriverInboxItem[];
  onRead: (ids: string[]) => void;
  onClose: () => void;
}) {
  // Snapshot initial unread IDs so "New" pills remain visible while the driver reads,
  // and pass explicit IDs so unseen messages arriving simultaneously are never cleared.
  const [freshIds] = useState<Set<string>>(() => new Set(items.filter((item) => !item.read_at).map((item) => item.id)));
  const markedRef = useRef(false);

  useEffect(() => {
    if (markedRef.current || freshIds.size === 0) return;
    markedRef.current = true;
    const ids = [...freshIds];
    void supabase.rpc('mark_inbox_read', { p_ids: ids }).then(({ error }) => {
      if (!error) onRead(ids);
    });
  }, [freshIds, onRead, supabase]);

  return (
    <Sheet title="Messages" onClose={onClose}>
      {items.length === 0 ? (
        <p className="py-8 text-center text-[16px] text-[var(--d-muted)]">No messages yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--d-hair)]">
          {items.map((item) => (
            <li key={item.id} className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[16.5px] font-bold leading-snug">{item.title}</p>
                {freshIds.has(item.id) && (
                  <span className="mt-0.5 shrink-0 rounded-full bg-[var(--d-gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--d-gold-text)]">
                    New
                  </span>
                )}
              </div>
              <p className="mt-1 text-[15px] leading-snug text-[var(--d-muted)]">{item.body}</p>
              <p className="mt-1.5 text-[13px] text-[var(--d-muted)] opacity-80">
                {new Date(item.created_at).toLocaleString('en-PK', {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZone: 'Asia/Karachi',
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
