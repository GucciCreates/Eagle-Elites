'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { osmLink, parseCoordinates } from '@/lib/live-van';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, Segmented, shortDate, timeOf } from './kit';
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
        setReady(!missingTable(loadError.message));
        setRows([]);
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
  }, [supabase, view]);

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
        ) : rows === null ? (
          <p className="text-sm text-zinc-500">Loading…</p>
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
        if (error) setReady(!missingTable(error.message));
        setRows(error ? [] : ((data ?? []) as DriverRow[]));
      });
  }, [supabase]);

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
      ) : rows === null ? (
        <p className="text-sm text-zinc-500">Loading…</p>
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
  profiles: { full_name: string; routes: { name: string } | null } | null;
};

/** Trips › Extra rides: who is waiting for a seat on a day they don't usually ride. */
export function ExtraRidesTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const [today] = useState(() => getPakistanDate());
  const [rows, setRows] = useState<ExtraRequest[] | null>(null);
  const [ready, setReady] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    void supabase
      .from('extra_ride_requests')
      .select('id, student_id, ride_date, note, status, created_at, profiles(full_name, routes(name))')
      .gte('ride_date', today)
      .neq('status', 'cancelled')
      .order('ride_date')
      .order('created_at')
      .limit(500)
      .then(({ data, error }) => {
        if (error) setReady(!missingTable(error.message));
        setRows(error ? [] : ((data ?? []) as unknown as ExtraRequest[]));
      });
  }, [supabase, today]);

  const decline = async (row: ExtraRequest) => {
    setBusy(row.id);
    const { error } = await supabase.from('extra_ride_requests').update({ status: 'declined' }).eq('id', row.id).eq('status', 'waiting');
    setBusy(null);
    if (!error) setRows((list) => (list ?? []).map((item) => (item.id === row.id ? { ...item, status: 'declined' } : item)));
  };

  const days = [...new Set((rows ?? []).map((row) => row.ride_date))];

  return (
    <Panel
      id="extra-rides-title"
      eyebrow="Seat swap"
      title="Extra rides"
      hint="Students who asked for a seat on a day they don't usually ride. They get one automatically, first asked first served: when the plan is made and a seat is free, or when someone on their route marks the day “not riding”. Regular riders always come first."
    >
      {!ready ? (
        <NeedsUpdate what="The extra-ride waitlist" />
      ) : rows === null ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : rows.length === 0 ? (
        <Empty>Nobody is waiting for an extra ride.</Empty>
      ) : (
        <div className="space-y-5">
          {days.map((day) => (
            <section key={day} aria-label={shortDate(day)}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">{day === today ? 'Today' : shortDate(day)}</h3>
              <ol className="space-y-2">
                {rows
                  .filter((row) => row.ride_date === day)
                  .map((row, index) => (
                    <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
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
                    </li>
                  ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Stops on the map                                                    */
/* ------------------------------------------------------------------ */

type Stop = { id: string; name: string; route_id: string | null; latitude: number | null; longitude: number | null };

/** Setup › Stops: where each pickup point is, so students see how far the van is. */
export function StopsTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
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
        setReady(!missingTable(points.error.message));
        setStops([]);
        return;
      }
      setStops((points.data ?? []) as Stop[]);
      setRoutes(Object.fromEntries(((routeRows.data ?? []) as { id: string; name: string }[]).map((route) => [route.id, route.name])));
    });
  }, [supabase]);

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
      ) : stops === null ? (
        <p className="text-sm text-zinc-500">Loading…</p>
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
