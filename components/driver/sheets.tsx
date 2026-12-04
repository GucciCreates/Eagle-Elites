'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { Sheet } from '@/components/driver/kit';
import { getPakistanDate } from '@/lib/date/pakistan';
import { firstName, shortTime } from '@/lib/driver/trip-flow';
import { compressImage, uploadPath } from '@/lib/upload/compress';
import type { ProblemType } from '@/lib/ops/trip-messages';

const missing = (message?: string) => /does not exist|schema cache|could not find/i.test(message ?? '');
const NOT_READY = 'This needs the latest database update. Please tell the office.';

const PROBLEMS: { type: ProblemType; label: string; icon: IconName }[] = [
  { type: 'traffic', label: 'Stuck in traffic', icon: 'clock' },
  { type: 'breakdown', label: 'Van problem', icon: 'wrench' },
  { type: 'accident', label: 'Accident', icon: 'alert' },
  { type: 'other', label: 'Something else', icon: 'chat' },
];

/** Problem report: one tap tells the office and the students. */
export function ProblemSheet({ onSend, onClose }: { onSend: (type: ProblemType) => Promise<void>; onClose: () => void }) {
  const [sending, setSending] = useState<ProblemType | null>(null);
  return (
    <Sheet title="What happened?" onClose={onClose}>
      <p className="-mt-2 mb-4 text-base text-[var(--d-muted)]">The office and your students are told on WhatsApp.</p>
      <div className="mb-4 grid grid-cols-2 gap-2.5">
        <a href="tel:1122" className="d-press flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-red-600 text-lg font-bold text-white">
          <Icon name="phone" size={20} /> Rescue 1122
        </a>
        <a href="tel:15" className="d-press flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-[var(--d-line)] text-lg font-bold">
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
            className="d-press flex min-h-[72px] items-center gap-4 rounded-[20px] border-2 border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-left text-xl font-bold disabled:opacity-60"
          >
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[rgba(248,113,113,0.14)] text-[var(--d-bad-text)]">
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
    onSaved(`${kind === 'fuel' ? 'Fuel' : 'Repair'} Rs ${rupees.toLocaleString('en-PK')} sent to the office`);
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
        Amount (Rs)
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={amount}
          onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 7))}
          placeholder="5000"
          className="ee-mono mt-2 block min-h-16 w-full rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-3xl outline-none focus:border-[var(--d-gold)]"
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
            className="ee-mono mt-2 block min-h-14 w-full rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-2xl outline-none focus:border-[var(--d-gold)]"
          />
        </label>
      )}

      <label className="d-press mt-4 flex min-h-20 cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed border-[var(--d-line)] px-4">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview of the photo just taken
          <img src={preview} alt="Receipt photo" className="h-14 w-14 rounded-lg object-cover" />
        ) : (
          <Icon name="camera" size={30} className="text-[var(--d-gold)]" />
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
        <p role="alert" className="mt-4 rounded-xl bg-[rgba(248,113,113,0.12)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || !amount}
        className="d-press mt-5 min-h-16 w-full rounded-2xl bg-[var(--d-gold)] text-xl font-extrabold text-[#06080c] disabled:opacity-50"
      >
        {saving ? 'Sending…' : 'Send to office'}
      </button>
    </Sheet>
  );
}

type Leave = { id: string; start_date: string; end_date: string; status: 'pending' | 'approved' | 'declined' };

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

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
            className={`d-press min-h-14 rounded-2xl border-2 text-base font-bold ${start === option.date ? 'border-[var(--d-gold)] bg-[rgba(232,187,64,0.14)]' : 'border-[var(--d-line)]'}`}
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
          className="min-h-12 rounded-xl border-2 border-[var(--d-line)] bg-[var(--d-bg)] px-3 text-base text-[var(--d-ink)]"
        />
      </label>

      <p className="mb-2 mt-4 text-base font-bold">How many days?</p>
      <div className="flex items-center gap-3">
        <button type="button" aria-label="One day less" onClick={() => setDays((d) => Math.max(1, d - 1))} className="d-press grid h-14 w-14 place-items-center rounded-2xl border-2 border-[var(--d-line)] text-3xl font-bold">
          −
        </button>
        <span className="ee-mono min-w-16 text-center text-3xl font-semibold" aria-live="polite">{days}</span>
        <button type="button" aria-label="One day more" onClick={() => setDays((d) => Math.min(14, d + 1))} className="d-press grid h-14 w-14 place-items-center rounded-2xl border-2 border-[var(--d-line)] text-3xl font-bold">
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
          className="mt-2 block min-h-14 w-full rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-bg)] px-4 text-lg outline-none focus:border-[var(--d-gold)]"
        />
      </label>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-[rgba(248,113,113,0.12)] px-4 py-3 text-base font-semibold text-[var(--d-bad-text)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        className="d-press mt-5 min-h-16 w-full rounded-2xl bg-[var(--d-gold)] text-xl font-extrabold text-[#06080c] disabled:opacity-50"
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

type TomorrowStop = { student_id: string; full_name: string; pickup_point: string | null; morning_time: string | null; evening_time: string | null };

/** Tomorrow's riders, so the driver can plan the route the night before. */
export function TomorrowSheet({ supabase, onClose }: { supabase: SupabaseClient; onClose: () => void }) {
  const [rows, setRows] = useState<TomorrowStop[] | null>(null);
  const tomorrow = addDays(getPakistanDate(), 1);

  useEffect(() => {
    void supabase.rpc('driver_trip_stops', { p_date: tomorrow }).then(({ data }) => setRows((data ?? []) as TomorrowStop[]));
  }, [supabase, tomorrow]);

  return (
    <Sheet title={`Tomorrow · ${dayLabel(tomorrow)}`} onClose={onClose}>
      {rows === null ? (
        <div role="status" className="space-y-2 py-4"><span className="sr-only">Loading…</span><div aria-hidden="true" className="ee-skeleton h-16" /><div aria-hidden="true" className="ee-skeleton h-16 opacity-70" /></div>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-lg text-[var(--d-muted)]">No trip planned yet. The plan is sent in the evening.</p>
      ) : (
        <ol>
          {rows.map((row, index) => (
            <li key={row.student_id} className="flex min-h-16 items-center gap-3 border-t border-[var(--d-line)] py-2">
              <span className="ee-mono grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-[var(--d-line)] text-base">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-semibold">{firstName(row.full_name)} {row.full_name.split(' ').slice(1).join(' ')}</span>
                <span className="block truncate text-sm text-[var(--d-muted)]">{row.pickup_point ?? 'Stop not set'}</span>
              </span>
              <span className="ee-mono shrink-0 text-base text-[var(--d-muted)]">{shortTime(row.morning_time) ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}
