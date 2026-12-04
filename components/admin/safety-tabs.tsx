'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { osmLink, parseCoordinates } from '@/lib/live-van';
import { feeAmount, feeOwed, parseFee } from '@/lib/extra-day-fee';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, pkr, Segmented, shortDate, timeOf, Loading, LoadError, useRetry } from './kit';
import { ghostBtn, input, label, primaryBtn } from './ui';

/* ------------------------------------------------------------------ */
/* Safety log                                                          */
/* ------------------------------------------------------------------ */

type IncidentKind = 'sos' | 'accident' | 'harassment' | 'unsafe_driving' | 'breakdown' | 'other';
type Incident = {
  id: string;
  reporter_id: string;
  reporter_role: 'student' | 'driver' | 'staff';
  kind: IncidentKind;
  note: string | null;
  trip_date: string;
  driver_id: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'open' | 'handling' | 'closed';
  resolution: string | null;
  created_at: string;
  drivers: { full_name: string } | null;
  coasters: { coaster_number: string } | null;
};

export const INCIDENT_LABELS: Record<IncidentKind, string> = {
  sos: 'SOS',
  accident: 'Accident',
  harassment: 'Harassment or behaviour',
  unsafe_driving: 'Unsafe driving',
  breakdown: 'Breakdown',
  other: 'Other',
};

/** People › Safety: SOS presses and private reports, then the driver checks shown to riders. */
export function SafetyTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const { attempt, failed, fail, retry } = useRetry();
  const [view, setView] = useState<'open' | 'closed'>('open');
  const [rows, setRows] = useState<Incident[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    let query = supabase
      .from('incidents')
      .select('id, reporter_id, reporter_role, kind, note, trip_date, driver_id, latitude, longitude, status, resolution, created_at, drivers(full_name), coasters(coaster_number)')
      .order('created_at', { ascending: false })
      .limit(100);
    query = view === 'open' ? query.neq('status', 'closed') : query.eq('status', 'closed');
    void query.then(async ({ data, error: loadError }) => {
      if (loadError) {
        if (missingTable(loadError.message)) setReady(false);
        else fail();
        return;
      }
      const list = (data ?? []) as unknown as Incident[];
      setRows(list);
      const ids = [...new Set(list.filter((row) => row.reporter_role === 'student').map((row) => row.reporter_id))];
      if (ids.length) {
        const { data: people } = await supabase.from('profiles').select('id, full_name, phone').in('id', ids);
        setNames(Object.fromEntries(((people ?? []) as { id: string; full_name: string; phone: string | null }[]).map((person) => [person.id, `${person.full_name}${person.phone ? ` · ${person.phone}` : ''}`])));
      }
    });
  }, [supabase, view, attempt, fail]);

  const move = async (row: Incident, status: Incident['status']) => {
    setBusy(row.id);
    setError('');
    const resolution = notes[row.id]?.trim() || row.resolution;
    const { error: saveError } = await supabase.from('incidents').update({ status, resolution: resolution || null }).eq('id', row.id);
    setBusy(null);
    if (saveError) {
      setError('Could not save. Try again.');
      return;
    }
    setRows((list) =>
      (list ?? [])
        .map((item) => (item.id === row.id ? { ...item, status, resolution: resolution || null } : item))
        .filter((item) => (view === 'open' ? item.status !== 'closed' : item.status === 'closed')),
    );
  };

  return (
    <div className="space-y-6">
      <Panel
        id="safety-title"
        eyebrow="Safety"
        title="SOS and reports"
        hint="From the SOS button in the student app and accidents or breakdowns drivers report. Drivers never see reports about them."
        action={<Segmented label="Show" value={view} onChange={setView} options={[{ key: 'open', label: 'Open' }, { key: 'closed', label: 'Closed' }]} />}
      >
        {!ready ? (
          <NeedsUpdate what="The safety log" />
        ) : failed ? (
          <LoadError what="the safety log" onRetry={retry} />
        ) : rows === null ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>{view === 'open' ? 'Nothing open. Good.' : 'No closed reports yet.'}</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.id} className={`rounded-xl border p-4 ${row.kind === 'sos' && row.status === 'open' ? 'border-red-400/40 bg-red-500/[0.06]' : 'border-zinc-800 bg-zinc-950/60'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={row.kind === 'sos' || row.kind === 'accident' || row.kind === 'harassment' ? 'bad' : 'warn'}>{INCIDENT_LABELS[row.kind]}</Pill>
                  <Pill tone={row.status === 'open' ? 'bad' : row.status === 'handling' ? 'info' : 'muted'}>{row.status === 'open' ? 'Open' : row.status === 'handling' ? 'Being handled' : 'Closed'}</Pill>
                  <span className="ml-auto text-xs text-zinc-500">
                    {shortDate(row.trip_date)} · {timeOf(row.created_at)}
                  </span>
                </div>
                <p className="mt-2 text-sm text-white">
                  {row.reporter_role === 'driver' ? `Driver ${row.drivers?.full_name ?? ''}` : row.reporter_role === 'staff' ? 'Staff' : names[row.reporter_id] ?? 'Student'}
                </p>
                <p className="text-xs text-zinc-400">
                  {[row.reporter_role === 'student' && row.drivers?.full_name ? `Driver ${row.drivers.full_name}` : null, row.coasters?.coaster_number ? `Van ${row.coasters.coaster_number}` : null]
                    .filter(Boolean)
                    .join(' · ') || 'No trip today'}
                  {row.latitude != null && row.longitude != null && (
                    <>
                      {' · '}
                      <a href={osmLink({ lat: Number(row.latitude), lng: Number(row.longitude) })} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline underline-offset-2">
                        Where they were
                      </a>
                    </>
                  )}
                </p>
                {row.note && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-zinc-900 px-3 py-2 text-sm text-zinc-200">{row.note}</p>}
                {row.resolution && <p className="mt-2 text-xs text-zinc-400">Outcome: {row.resolution}</p>}
                {canEdit && row.status !== 'closed' && (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <label className="sr-only" htmlFor={`inc-${row.id}`}>
                      What was done
                    </label>
                    <input
                      id={`inc-${row.id}`}
                      value={notes[row.id] ?? ''}
                      maxLength={1000}
                      onChange={(event) => setNotes((current) => ({ ...current, [row.id]: event.target.value }))}
                      placeholder="What was done (optional)"
                      className={`${input} sm:flex-1`}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      {row.status === 'open' && (
                        <button type="button" disabled={busy === row.id} onClick={() => void move(row, 'handling')} className={ghostBtn}>
                          Handling it
                        </button>
                      )}
                      <button type="button" disabled={busy === row.id} onClick={() => void move(row, 'closed')} className={`${primaryBtn} ${row.status === 'open' ? '' : 'col-span-2'}`}>
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      </Panel>
      <DriverChecks canEdit={canEdit} />
    </div>
  );
}

type DriverRow = {
  id: string;
  full_name: string;
  cnic_checked_on: string | null;
  licence_checked_on: string | null;
  licence_expires_on: string | null;
  police_check_on: string | null;
  driving_since: number | null;
};

const CHECK_FIELDS = [
  { key: 'cnic_checked_on', label: 'ID card checked' },
  { key: 'licence_checked_on', label: 'Licence checked' },
  { key: 'licence_expires_on', label: 'Licence expires' },
  { key: 'police_check_on', label: 'Police check done' },
] as const;

/** What riders see as "verified", from the dates the office entered. */
export function driverBadges(row: Pick<DriverRow, 'cnic_checked_on' | 'licence_checked_on' | 'licence_expires_on' | 'police_check_on'>, today: string) {
  return {
    cnic: Boolean(row.cnic_checked_on),
    licence: Boolean(row.licence_checked_on) && (!row.licence_expires_on || row.licence_expires_on >= today),
    licenceSoon: Boolean(row.licence_expires_on) && row.licence_expires_on! >= today && row.licence_expires_on! <= addDays(today, 30),
    police: Boolean(row.police_check_on) && row.police_check_on! >= addDays(today, -730),
  };
}

function DriverChecks({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const { attempt, failed, fail, retry } = useRetry();
  const [today] = useState(() => getPakistanDate());
  const [rows, setRows] = useState<DriverRow[] | null>(null);
  const [ready, setReady] = useState(true);
  const [editing, setEditing] = useState<DriverRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    void supabase
      .from('drivers')
      .select('id, full_name, cnic_checked_on, licence_checked_on, licence_expires_on, police_check_on, driving_since')
      .eq('active', true)
      .order('full_name')
      .then(({ data, error }) => {
        if (error) {
          if (missingTable(error.message)) setReady(false);
          else fail();
          return;
        }
        setRows((data ?? []) as DriverRow[]);
      });
  }, [supabase, attempt, fail]);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    setNotice('');
    const { id, full_name: _name, ...fields } = editing;
    void _name;
    const { error } = await supabase
      .from('drivers')
      .update({
        ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value === '' ? null : value])),
        driving_since: editing.driving_since ? Number(editing.driving_since) : null,
      })
      .eq('id', id);
    setSaving(false);
    if (error) {
      setNotice('Could not save. Check the year is between 1950 and 2100.');
      return;
    }
    setRows((list) => (list ?? []).map((row) => (row.id === id ? editing : row)));
    setEditing(null);
    setNotice('Saved. Riders see the new badges today.');
  };

  return (
    <Panel id="driver-checks-title" eyebrow="Shown to riders" title="Driver checks" hint="Enter the date you checked each document. Riders see “ID checked”, “Licence valid” and “Police check” badges, never the dates or documents.">
      {!ready ? (
        <NeedsUpdate what="Driver checks" />
      ) : failed ? (
        <LoadError what="driver checks" onRetry={retry} />
      ) : rows === null ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>No active drivers.</Empty>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {rows.map((row) => {
            const badges = driverBadges(row, today);
            return (
              <li key={row.id} className="py-3">
                {editing?.id === row.id ? (
                  <div className="space-y-3">
                    <p className="font-medium text-white">{row.full_name}</p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      {CHECK_FIELDS.map((field) => (
                        <label key={field.key} className="block">
                          <span className={label}>{field.label}</span>
                          <input type="date" value={editing[field.key] ?? ''} onChange={(event) => setEditing({ ...editing, [field.key]: event.target.value })} className={input} />
                        </label>
                      ))}
                      <label className="block">
                        <span className={label}>Driving since (year)</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1950}
                          max={2100}
                          value={editing.driving_since ?? ''}
                          onChange={(event) => setEditing({ ...editing, driving_since: event.target.value ? Number(event.target.value) : null })}
                          className={input}
                        />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void save()} disabled={saving} className={primaryBtn}>
                        {saving ? 'Saving…' : 'Save'}
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className={ghostBtn}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium text-white">{row.full_name}</p>
                    <Pill tone={badges.cnic ? 'good' : 'muted'}>ID {badges.cnic ? '✓' : '—'}</Pill>
                    <Pill tone={badges.licence ? (badges.licenceSoon ? 'warn' : 'good') : 'muted'}>
                      Licence {badges.licence ? (badges.licenceSoon ? 'expires soon' : '✓') : row.licence_checked_on ? 'expired' : '—'}
                    </Pill>
                    <Pill tone={badges.police ? 'good' : 'muted'}>Police {badges.police ? '✓' : '—'}</Pill>
                    {canEdit && (
                      <button type="button" onClick={() => setEditing(row)} className="min-h-9 rounded-lg px-2 text-sm text-sky-300 hover:text-sky-200">
                        Edit
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {notice && <p className="mt-3 text-sm text-zinc-300">{notice}</p>}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Extra-ride waitlist                                                 */
/* ------------------------------------------------------------------ */

type ExtraRequest = {
  id: string;
  student_id: string;
  ride_date: string;
  note: string | null;
  status: 'waiting' | 'given' | 'declined' | 'cancelled';
  created_at: string;
  fee?: number | string | null;
  fee_paid_at?: string | null;
  profiles: { full_name: string; routes: { name: string } | null } | null;
};

const EXTRA_COLUMNS = 'id, student_id, ride_date, note, status, created_at, profiles(full_name, routes(name))';
const FEE_COLUMNS = `${EXTRA_COLUMNS}, fee, fee_paid_at`;

/**
 * Trips › Extra rides: who is waiting for a seat on a day they don't usually
 * ride, plus any extra-day fee the office decided to charge.
 */
export function ExtraRidesTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const { attempt, failed, fail, retry } = useRetry();
  const [today] = useState(() => getPakistanDate());
  const [rows, setRows] = useState<ExtraRequest[] | null>(null);
  const [unpaid, setUnpaid] = useState<ExtraRequest[]>([]);
  const [collected, setCollected] = useState<number | null>(null);
  const [ready, setReady] = useState(true);
  const [fees, setFees] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const upcoming = (columns: string) =>
      supabase.from('extra_ride_requests').select(columns).gte('ride_date', today).neq('status', 'cancelled').order('ride_date').order('created_at').limit(500);
    void (async () => {
      let result = await upcoming(FEE_COLUMNS);
      let withFees = true;
      if (result.error) {
        withFees = false;
        result = await upcoming(EXTRA_COLUMNS);
      }
      if (result.error) {
        if (missingTable(result.error.message)) setReady(false);
        else fail();
        return;
      }
      setFees(withFees);
      setRows((result.data ?? []) as unknown as ExtraRequest[]);
      if (!withFees) return;
      const [owed, paid] = await Promise.all([
        supabase
          .from('extra_ride_requests')
          .select(FEE_COLUMNS)
          .lt('ride_date', today)
          .eq('status', 'given')
          .not('fee', 'is', null)
          .is('fee_paid_at', null)
          .order('ride_date')
          .limit(500),
        supabase.from('extra_ride_requests').select('fee').gte('fee_paid_at', `${today.slice(0, 7)}-01T00:00:00+05:00`).limit(5000),
      ]);
      setUnpaid(owed.error ? [] : ((owed.data ?? []) as unknown as ExtraRequest[]));
      setCollected(paid.error ? null : (paid.data ?? []).reduce((sum, row) => sum + (feeAmount(row as { fee: number | string | null }) ?? 0), 0));
    })();
  }, [supabase, today, attempt, fail]);

  const patch = (id: string, change: Partial<ExtraRequest>) => {
    setRows((list) => (list ?? []).map((item) => (item.id === id ? { ...item, ...change } : item)));
    setUnpaid((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));
  };

  const decline = async (row: ExtraRequest) => {
    setBusy(row.id);
    const { error } = await supabase.from('extra_ride_requests').update({ status: 'declined' }).eq('id', row.id).eq('status', 'waiting');
    setBusy(null);
    if (!error) patch(row.id, { status: 'declined' });
  };

  const saveFee = async (row: ExtraRequest, fee: number | null) => {
    const { error } = await supabase.from('extra_ride_requests').update({ fee, fee_paid_at: fee === null ? null : row.fee_paid_at ?? null }).eq('id', row.id);
    if (error) return 'Could not save the fee.';
    patch(row.id, { fee, fee_paid_at: fee === null ? null : row.fee_paid_at ?? null });
    return null;
  };

  const setPaid = async (row: ExtraRequest, paid: boolean) => {
    setBusy(row.id);
    const at = paid ? new Date().toISOString() : null;
    const { error } = await supabase.from('extra_ride_requests').update({ fee_paid_at: at }).eq('id', row.id);
    setBusy(null);
    if (error) return;
    patch(row.id, { fee_paid_at: at });
    const amount = feeAmount(row) ?? 0;
    setCollected((total) => (total === null ? total : total + (paid ? amount : -amount)));
  };

  const upcoming = (rows ?? []).filter((row) => row.ride_date >= today);
  const days = [...new Set(upcoming.map((row) => row.ride_date))];
  // Loaded as unpaid; a row marked paid stays (showing "paid", with Undo) until the next visit.
  const stillOwed = unpaid.filter((row) => row.ride_date < today && (feeOwed(row) || (row.status === 'given' && feeAmount(row) !== null)));

  const item = (row: ExtraRequest, index: number) => (
    <li key={row.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="ee-mono w-5 text-xs text-zinc-500">{index + 1}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-white">{row.profiles?.full_name ?? 'Student'}</span>
          <span className="block truncate text-xs text-zinc-400">
            {row.profiles?.routes?.name ?? 'No route'}
            {row.note ? ` · ${row.note}` : ''}
          </span>
        </span>
        <Pill tone={row.status === 'given' ? 'good' : row.status === 'declined' ? 'muted' : 'info'}>{row.status === 'given' ? 'Seat given' : row.status === 'declined' ? 'Declined' : 'Waiting'}</Pill>
        {canEdit && row.status === 'waiting' && (
          <button type="button" disabled={busy === row.id} onClick={() => void decline(row)} className="min-h-9 rounded-lg px-2 text-sm text-zinc-400 hover:text-white">
            Decline
          </button>
        )}
      </div>
      {fees && (row.status === 'waiting' || row.status === 'given') && (
        <FeeControl row={row} busy={busy === row.id} onSave={(fee) => saveFee(row, fee)} onPaid={(paid) => void setPaid(row, paid)} />
      )}
    </li>
  );

  return (
    <Panel
      id="extra-rides-title"
      eyebrow="Seat swap"
      title="Extra rides"
      hint="Students who asked for a seat on a day they don't usually ride. They get one automatically, first asked first served: when the plan is made and a seat is free, or when someone on their route marks the day “not riding”. Regular riders always come first. Add a fee only when you charge for that day; the student sees it on their My week page."
      action={fees && collected !== null ? <span className="text-xs text-zinc-400">Extra-day fees this month: <span className="ee-mono font-semibold text-white">{pkr(collected)}</span></span> : undefined}
    >
      {!ready ? (
        <NeedsUpdate what="The extra-ride waitlist" />
      ) : failed ? (
        <LoadError what="extra rides" onRetry={retry} />
      ) : rows === null ? (
        <Loading />
      ) : (
        <div className="space-y-5">
          {stillOwed.length > 0 && (
            <section aria-label="Fees not paid yet">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">Fees not paid yet</h3>
              <ol className="space-y-2">{stillOwed.map((row, index) => item(row, index))}</ol>
            </section>
          )}
          {upcoming.length === 0 ? (
            <Empty>Nobody is waiting for an extra ride.</Empty>
          ) : (
            days.map((day) => (
              <section key={day} aria-label={shortDate(day)}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">{day === today ? 'Today' : shortDate(day)}</h3>
                <ol className="space-y-2">{upcoming.filter((row) => row.ride_date === day).map((row, index) => item(row, index))}</ol>
              </section>
            ))
          )}
          {!fees && <p className="text-xs text-zinc-500">Extra-day fees need the latest database update.</p>}
        </div>
      )}
    </Panel>
  );
}

/** Add, change or remove a request's fee, and mark it paid. */
function FeeControl({
  row,
  busy,
  onSave,
  onPaid,
}: {
  row: ExtraRequest;
  busy: boolean;
  onSave: (fee: number | null) => Promise<string | null>;
  onPaid: (paid: boolean) => void;
}) {
  const fee = feeAmount(row);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(fee === null ? '' : String(fee));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (editing) {
    const save = async () => {
      const value = parseFee(text);
      if (value === 'invalid') {
        setError('Type an amount in rupees, like 500. Leave it empty for no fee.');
        return;
      }
      setSaving(true);
      const problem = await onSave(value);
      setSaving(false);
      if (problem) setError(problem);
      else {
        setError('');
        setEditing(false);
      }
    };
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-2">
        <label className="sr-only" htmlFor={`fee-${row.id}`}>
          Fee for {row.profiles?.full_name ?? 'this student'} in rupees
        </label>
        <input
          id={`fee-${row.id}`}
          inputMode="numeric"
          autoFocus
          value={text}
          placeholder="PKR, empty for no fee"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void save();
          }}
          className={`${input} !min-h-9 max-w-[12rem] !py-1.5`}
        />
        <button type="button" disabled={saving} onClick={() => void save()} className={ghostBtn}>
          {saving ? 'Saving…' : 'Save fee'}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="min-h-9 px-2 text-xs text-zinc-400 hover:text-white">
          Cancel
        </button>
        {error && <p className="w-full text-xs text-red-300">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-2 text-xs">
      {fee === null ? (
        <>
          <span className="text-zinc-500">No fee</span>
          <button type="button" onClick={() => setEditing(true)} className="min-h-9 px-2 text-zinc-400 underline underline-offset-4 hover:text-white">
            Add fee
          </button>
        </>
      ) : row.fee_paid_at ? (
        <>
          <Pill tone="good">{pkr(fee)} paid</Pill>
          <button type="button" disabled={busy} onClick={() => onPaid(false)} className="min-h-9 px-2 text-zinc-400 underline underline-offset-4 hover:text-white">
            Undo
          </button>
        </>
      ) : (
        <>
          <Pill tone="warn">Fee {pkr(fee)}</Pill>
          {row.status === 'given' && (
            <button type="button" disabled={busy} onClick={() => onPaid(true)} className={ghostBtn}>
              Mark paid
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setText(String(fee));
              setEditing(true);
            }}
            className="min-h-9 px-2 text-zinc-400 underline underline-offset-4 hover:text-white"
          >
            Change
          </button>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stops on the map                                                    */
/* ------------------------------------------------------------------ */

type Stop = { id: string; name: string; route_id: string | null; latitude: number | null; longitude: number | null };

/** Setup › Stops: where each pickup point is, so students see how far the van is. */
export function StopsTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const { attempt, failed, fail, retry } = useRetry();
  const [stops, setStops] = useState<Stop[] | null>(null);
  const [routes, setRoutes] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [filter, setFilter] = useState<'missing' | 'all'>('missing');

  useEffect(() => {
    void Promise.all([supabase.from('pickup_points').select('id, name, route_id, latitude, longitude').order('name'), supabase.from('routes').select('id, name')]).then(([points, routeRows]) => {
      if (points.error) {
        if (missingTable(points.error.message)) setReady(false);
        else fail();
        return;
      }
      setStops((points.data ?? []) as Stop[]);
      setRoutes(Object.fromEntries(((routeRows.data ?? []) as { id: string; name: string }[]).map((route) => [route.id, route.name])));
    });
  }, [supabase, attempt, fail]);

  const save = async (stop: Stop) => {
    const text = drafts[stop.id] ?? '';
    const point = text.trim() ? parseCoordinates(text) : null;
    if (text.trim() && !point) {
      setErrors((current) => ({ ...current, [stop.id]: 'Paste a map link or type “33.6844, 73.0479”.' }));
      return;
    }
    setSaving(stop.id);
    const { error } = await supabase
      .from('pickup_points')
      .update({ latitude: point ? Number(point.lat.toFixed(6)) : null, longitude: point ? Number(point.lng.toFixed(6)) : null })
      .eq('id', stop.id);
    setSaving(null);
    if (error) {
      setErrors((current) => ({ ...current, [stop.id]: missingTable(error.message) ? 'Needs the latest database update.' : 'Could not save.' }));
      return;
    }
    setErrors((current) => ({ ...current, [stop.id]: '' }));
    setDrafts((current) => ({ ...current, [stop.id]: '' }));
    setStops((list) => (list ?? []).map((item) => (item.id === stop.id ? { ...item, latitude: point?.lat ?? null, longitude: point?.lng ?? null } : item)));
  };

  const missing = (stops ?? []).filter((stop) => stop.latitude == null).length;
  const shown = (stops ?? []).filter((stop) => filter === 'all' || stop.latitude == null);

  return (
    <Panel
      id="stops-title"
      eyebrow="Live van"
      title="Stops on the map"
      hint="In Google Maps, press and hold on the stop, then copy the numbers (or the link) and paste them here. Students at a stop with a location see how far the van is and when to leave."
      action={<Segmented label="Show" value={filter} onChange={setFilter} options={[{ key: 'missing', label: 'Not set', count: missing }, { key: 'all', label: 'All' }]} />}
    >
      {!ready ? (
        <NeedsUpdate what="Stop locations" />
      ) : failed ? (
        <LoadError what="stops" onRetry={retry} />
      ) : stops === null ? (
        <Loading />
      ) : shown.length === 0 ? (
        <Empty>{filter === 'missing' ? 'Every stop has a location.' : 'No stops yet.'}</Empty>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {shown.map((stop) => (
            <li key={stop.id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="min-w-0 flex-1 truncate text-sm font-medium text-white">{stop.name}</p>
                <span className="text-xs text-zinc-500">{stop.route_id ? routes[stop.route_id] ?? '' : ''}</span>
                {stop.latitude != null && stop.longitude != null ? (
                  <a href={osmLink({ lat: Number(stop.latitude), lng: Number(stop.longitude) })} target="_blank" rel="noopener noreferrer" className="ee-mono text-xs text-sky-300 underline underline-offset-2">
                    {Number(stop.latitude).toFixed(4)}, {Number(stop.longitude).toFixed(4)}
                  </a>
                ) : (
                  <Pill tone="warn">Not set</Pill>
                )}
              </div>
              {canEdit && (
                <div className="mt-2 flex gap-2">
                  <label className="sr-only" htmlFor={`stop-${stop.id}`}>
                    Location of {stop.name}
                  </label>
                  <input
                    id={`stop-${stop.id}`}
                    value={drafts[stop.id] ?? ''}
                    onChange={(event) => setDrafts((current) => ({ ...current, [stop.id]: event.target.value }))}
                    placeholder={stop.latitude != null ? 'Paste a new location to change it' : 'Paste a map link or 33.6844, 73.0479'}
                    className={`${input} flex-1`}
                  />
                  <button type="button" disabled={saving === stop.id || !(drafts[stop.id] ?? '').trim()} onClick={() => void save(stop)} className={ghostBtn}>
                    {saving === stop.id ? 'Saving…' : 'Save'}
                  </button>
                </div>
              )}
              {errors[stop.id] && <p className="mt-1 text-xs text-red-300">{errors[stop.id]}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
