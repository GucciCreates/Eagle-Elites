'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PrivatePhoto } from '@/components/admin/kit';
import { IconTile } from '@/components/ui/icons';
import { createClient } from '@/lib/supabase/client';
import { formatCnic } from '@/lib/cnic';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { feeDate } from '@/lib/fees';
import { bucketForKind, documentLabel, PHOTO_REASONS, photosIn, REQUIRED_KINDS, type DocumentKind, type StudentDocument } from '@/lib/onboarding/documents';
import { REJECTION_REASONS } from '@/lib/onboarding/rejection-reasons';
import { notifyWhatsApp, type NotifyResponse } from '@/lib/whatsapp/client';
import { formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';

export type ApplicationRow = {
  id: string;
  full_name: string;
  email: string;
  user_type: string;
  institution: string;
  phone: string;
  pickup_area: string;
  applied_at: string;
  status: string;
  gender?: 'female' | 'male' | null;
  departure_group_id?: string | null;
  requested_route_id?: string | null;
  pickup_point_id?: string | null;
  payment_reference?: string | null;
  guardian_name?: string | null;
  guardian_phone?: string | null;
  guardian_relation?: string | null;
  waitlisted?: boolean | null;
  resubmission_count?: number | null;
};

type Props = {
  applications: ApplicationRow[];
  /** Left the queue: approved, sent back or turned down. */
  onDecided: (id: string) => void;
  routes: { id: string; name: string; price: number }[];
  groups: { id: string; university: string; department: string }[];
  /** Operations staff and owners; accounts staff can't see CNICs. */
  canDecide: boolean;
  onWhatsApp: (result: NotifyResponse) => void;
  onActivity: (action: string, details: Record<string, unknown>) => void;
};

type Doc = StudentDocument & { student_id: string };
type Mark = { again: false } | { again: true; reason: string };
const ALL_KINDS: DocumentKind[] = [...REQUIRED_KINDS, 'uni_card'];

function parseDbTime(iso: string) {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

function waitLabel(iso: string | null) {
  if (!iso) return { text: 'not submitted', tone: 'text-zinc-400' };
  const hours = (Date.now() - parseDbTime(iso).getTime()) / 36e5;
  const text = hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min` : hours < 48 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} days`;
  return { text: `waiting ${text}`, tone: hours > 24 ? 'text-red-300' : hours > 12 ? 'text-amber-300' : 'text-emerald-300' };
}

/**
 * Riders › Applications: check each CNIC photo, then approve with the first
 * riding day (which is also the student's fee day), or ask for single photos
 * again. The student keeps their place either way.
 */
export default function ApplicationsTab({ applications, onDecided, routes, groups, canDecide, onWhatsApp, onActivity }: Props) {
  const [supabase] = useState(() => createClient());
  const [points, setPoints] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [cnics, setCnics] = useState<Record<string, string>>({});

  useEffect(() => {
    void supabase
      .from('pickup_points')
      .select('id, name')
      .then(({ data }) => {
        if (data) setPoints(Object.fromEntries(data.map((p: { id: string; name: string }) => [p.id, p.name])));
      });
  }, [supabase]);

  const ids = applications.map((app) => app.id).sort().join(',');
  const load = useCallback(async () => {
    if (!canDecide) return;
    const list = ids ? ids.split(',') : [];
    if (!list.length) return setDocs([]);
    const [photos, numbers] = await Promise.all([
      supabase.from('student_documents').select('id, student_id, kind, path, status, reason').in('student_id', list),
      supabase.from('student_cnics').select('student_id, cnic').in('student_id', list),
    ]);
    if (photos.data) setDocs(photos.data as Doc[]);
    if (numbers.data) setCnics(Object.fromEntries((numbers.data as { student_id: string; cnic: string }[]).map((row) => [row.student_id, row.cnic])));
  }, [canDecide, ids, supabase]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the photos load when the queue changes
    void load();
  }, [load]);

  const sorted = useMemo(() => [...applications].sort((a, b) => (a.applied_at ?? '').localeCompare(b.applied_at ?? '')), [applications]);

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 sm:p-5">
      <div className="mb-5">
        <h2 className="text-xl font-semibold text-white">Applications</h2>
        <p className="text-sm text-zinc-400">{applications.length} to check · oldest first</p>
        {!canDecide && <p className="mt-2 text-sm text-amber-200">CNIC photos are private. Operations staff or the owner check them and approve.</p>}
      </div>
      {sorted.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-700 bg-zinc-950/60 p-8 text-center text-zinc-400">
          <IconTile name="clipboard" className="mx-auto" />
          <p className="mt-3 text-lg text-white">No applications to check</p>
        </div>
      ) : (
        <div className="space-y-4">
          {sorted.map((app) => (
            <Application
              key={app.id}
              supabase={supabase}
              app={app}
              cnic={cnics[app.id] ?? null}
              docs={docs?.filter((doc) => doc.student_id === app.id) ?? null}
              stop={(app.pickup_point_id && points[app.pickup_point_id]) || app.pickup_area}
              routes={routes}
              group={groups.find((g) => g.id === app.departure_group_id) ?? null}
              canDecide={canDecide}
              onDecided={onDecided}
              onStale={() => void load()}
              onWhatsApp={onWhatsApp}
              onActivity={onActivity}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Application({ supabase, app, cnic, docs, stop, routes, group, canDecide, onDecided, onStale, onWhatsApp, onActivity }: Pick<Props, 'routes' | 'canDecide' | 'onDecided' | 'onWhatsApp' | 'onActivity'> & {
  supabase: ReturnType<typeof createClient>;
  app: ApplicationRow;
  cnic: string | null;
  docs: Doc[] | null;
  stop: string | null;
  group: { university: string; department: string } | null;
  /** The student replaced a photo while this was open. */
  onStale: () => void;
}) {
  const today = getPakistanDate();
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [routeId, setRouteId] = useState(app.requested_route_id ?? '');
  const [start, setStart] = useState(() => addDays(today, 1));
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const wait = waitLabel(app.applied_at);
  const route = routes.find((r) => r.id === app.requested_route_id);
  // A mark belongs to one photo: a newer one starts unmarked.
  const markOf = (doc: Doc) => marks[doc.path];
  const setMark = (doc: Doc, mark: Mark) => setMarks((all) => ({ ...all, [doc.path]: mark }));
  const again = (docs ?? []).filter((doc) => markOf(doc)?.again);
  const complete = photosIn(docs ?? []) === REQUIRED_KINDS.length;
  const resent = (docs ?? []).some((doc) => doc.status === 'accepted');

  const facts: [string, string | null | undefined][] = [
    ['CNIC', cnic ? formatCnic(cnic) : null],
    ['Mobile', app.phone],
    [app.guardian_relation || 'Guardian', app.guardian_name ? `${app.guardian_name} · ${app.guardian_phone ?? ''}` : null],
    ['Campus', group ? `${group.university} · ${group.department}` : app.institution],
    ['Route', route?.name],
    ['Pickup stop', stop],
  ];

  const fail = (message: string) => {
    setError(message);
    setBusy(false);
  };

  const approve = async () => {
    setBusy(true);
    setError('');
    const { error: failed } = await supabase
      .from('profiles')
      .update({ status: 'active', approved_at: new Date().toISOString(), waitlisted: false, route_id: routeId, fee_start_date: start })
      .eq('id', app.id);
    if (failed) return fail(`Couldn’t approve: ${failed.message}`);
    onActivity('Approved student application', { student_name: app.full_name, first_ride: start });
    void notifyWhatsApp({ event: 'approval', studentId: app.id }).then(onWhatsApp);
    onDecided(app.id);
  };

  const askAgain = async () => {
    if (again.some((doc) => (markOf(doc) as { reason: string }).reason.trim().length < 3)) return setError('Pick what is wrong with each photo you are sending back.');
    setBusy(true);
    setError('');
    // The good ones first, so only the bad ones are asked for.
    const good = (docs ?? []).filter((doc) => markOf(doc)?.again === false && doc.status !== 'accepted');
    for (const doc of [...good, ...again]) {
      const mark = markOf(doc) as Mark;
      const { error: failed } = await supabase.rpc('review_document', { p_id: doc.id, p_path: doc.path, p_accept: !mark.again, p_reason: mark.again ? mark.reason.trim() : null });
      if (failed) {
        onStale();
        return fail(failed.message);
      }
    }
    onActivity('Asked for photos again', { student_name: app.full_name, photos: again.length });
    void notifyWhatsApp({ event: 'rejection', studentId: app.id }).then(onWhatsApp);
    // A uni card is optional, so asking for only that keeps the application here.
    if (again.some((doc) => doc.kind !== 'uni_card')) return onDecided(app.id);
    setMarks({});
    setBusy(false);
    onStale();
  };

  const askForPhotos = async () => {
    setBusy(true);
    setError('');
    const { error: failed } = await supabase.from('profiles').update({ status: 'payment_pending' }).eq('id', app.id);
    if (failed) return fail(`Couldn’t send back: ${failed.message}`);
    onActivity('Asked for CNIC photos', { student_name: app.full_name });
    onDecided(app.id);
  };

  const reject = async () => {
    const preset = REJECTION_REASONS.find((r) => r.code === code);
    if (!preset) return setError('Pick a reason first.');
    if (code === 'other' && note.trim().length < 5) return setError('Add a short note for “Other” so the student knows what to fix.');
    setBusy(true);
    setError('');
    const { error: failed } = await supabase
      .from('profiles')
      .update({ status: 'rejected', rejection_code: code, rejected_reason: [preset.message, note.trim()].filter(Boolean).join(' ') })
      .eq('id', app.id);
    if (failed) return fail(`Couldn’t turn down: ${failed.message}`);
    onActivity('Rejected student application', { student_name: app.full_name });
    void notifyWhatsApp({ event: 'rejection', studentId: app.id }).then(onWhatsApp);
    onDecided(app.id);
  };

  const pill = 'rounded-full px-2.5 py-1 text-xs';
  const field = 'mt-1 min-h-11 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm text-white';

  return (
    <article aria-label={app.full_name} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-white">{app.full_name}</h3>
          <p className="truncate text-sm text-zinc-400">{app.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={`${pill} bg-zinc-900 ${wait.tone}`}>{wait.text}</span>
          {app.gender && <span className={`${pill} bg-zinc-800 text-zinc-200`}>{app.gender === 'female' ? 'Female' : 'Male'}</span>}
          {app.user_type === 'faculty' && <span className={`${pill} bg-zinc-800 text-zinc-200`}>Faculty / staff</span>}
          {app.waitlisted && <span className={`${pill} bg-amber-500/15 text-amber-200`}>Waitlist: route is full</span>}
          {(app.resubmission_count ?? 0) > 0 && <span className={`${pill} bg-blue-500/15 text-blue-200`}>Applied again ×{app.resubmission_count}</span>}
        </div>
      </header>

      <dl className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
        {facts
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name} className="min-w-0 rounded-xl bg-zinc-900/80 px-3 py-2">
              <dt className="text-xs text-zinc-400">{name}</dt>
              <dd className={`break-words text-zinc-100 ${name === 'CNIC' ? 'ee-mono' : ''}`}>{value}</dd>
            </div>
          ))}
      </dl>

      {canDecide && (
        <>
          {docs === null ? (
            <p className="mt-4 text-sm text-zinc-400">Loading photos…</p>
          ) : (
            <ul aria-label="Photos" className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {ALL_KINDS.map((kind) => {
                const doc = docs.find((row) => row.kind === kind);
                if (!doc && kind === 'uni_card') return null;
                const label = documentLabel(kind, app.guardian_relation, 'Student’s');
                const mark = doc && markOf(doc);
                return (
                  <li key={kind} className={`min-w-0 rounded-xl border p-2.5 ${mark?.again ? 'border-red-400/50' : mark || doc?.status === 'accepted' ? 'border-emerald-500/40' : 'border-zinc-800'}`}>
                    <p className="mb-2 flex items-center justify-between gap-2 text-sm font-medium text-white">
                      {label}
                      {doc?.status === 'accepted' ? <span className="text-xs text-emerald-300">Accepted</span> : doc && resent && <span className="text-xs text-yellow-300">New photo</span>}
                    </p>
                    <div className="h-44 overflow-hidden rounded-lg bg-zinc-900 [&_img]:h-44">
                      {doc ? <PrivatePhoto key={doc.path} supabase={supabase} bucket={bucketForKind(kind)} path={doc.path} label={`${label}, ${app.full_name}`} big /> : <span className="grid h-full place-items-center text-sm text-zinc-400">Not sent</span>}
                    </div>
                    {doc && (
                      <>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <button type="button" aria-pressed={mark?.again === false} aria-label={`${label}: looks good`} disabled={busy} onClick={() => setMark(doc, { again: false })} className={`min-h-10 rounded-lg px-2 text-[13px] font-semibold ${mark?.again === false ? 'bg-emerald-500 text-emerald-950' : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'}`}>
                            Looks good
                          </button>
                          <button type="button" aria-pressed={Boolean(mark?.again)} aria-label={`${label}: ask again`} disabled={busy} onClick={() => setMark(doc, { again: true, reason: '' })} className={`min-h-10 rounded-lg px-2 text-[13px] font-semibold ${mark?.again ? 'bg-red-500 text-white' : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'}`}>
                            Ask again
                          </button>
                        </div>
                        {mark?.again && (
                          <select aria-label={`What is wrong with ${label}`} value={mark.reason} onChange={(event) => setMark(doc, { again: true, reason: event.target.value })} className={field}>
                            <option value="">What is wrong?</option>
                            {PHOTO_REASONS.map((reason) => (
                              <option key={reason}>{reason}</option>
                            ))}
                          </select>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-4 border-t border-zinc-800 pt-4">
            {error && (
              <p role="alert" className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                {error}
              </p>
            )}
            {again.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-300">The student only retakes {again.length === 1 ? 'this photo' : 'these photos'} and keeps their place.</p>
                <button type="button" disabled={busy} onClick={() => void askAgain()} className="min-h-11 rounded-xl bg-red-500 px-5 text-sm font-semibold text-white disabled:opacity-40">
                  {busy ? 'Sending…' : `Ask for ${again.length} photo${again.length === 1 ? '' : 's'} again`}
                </button>
              </div>
            ) : docs && !complete ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-300">This application came in without all required photos.</p>
                <button type="button" disabled={busy} onClick={() => void askForPhotos()} className="min-h-11 rounded-xl bg-yellow-400 px-5 text-sm font-semibold text-black disabled:opacity-40">
                  {busy ? 'Sending…' : 'Ask for the photos'}
                </button>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-end">
                <label className="text-xs text-zinc-400">
                  Route
                  <select value={routeId} onChange={(event) => setRouteId(event.target.value)} className={field}>
                    <option value="">Pick a route</option>
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs text-zinc-400">
                  First day they can ride
                  <input type="date" min={today} value={start} onChange={(event) => setStart(event.target.value)} className={field} />
                </label>
                <button type="button" disabled={busy || !docs || !routeId || !start || start < today} onClick={() => void approve()} className="min-h-11 rounded-xl bg-emerald-500 px-6 text-sm font-semibold text-black disabled:opacity-40">
                  {busy ? 'Approving…' : 'Approve'}
                </button>
                {start && <p className="text-xs text-zinc-400 sm:col-span-3">First fee due {feeDate(start, today)}, then every month on that date. The app doesn’t track the {formatPkr(RESERVE_FEE)} reserve fee.</p>}
              </div>
            )}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer py-1 text-zinc-400 hover:text-white">Something else is wrong</summary>
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {REJECTION_REASONS.map((reason) => (
                    <button key={reason.code} type="button" aria-pressed={code === reason.code} onClick={() => setCode(reason.code)} className={`min-h-9 rounded-full px-3 text-xs ${code === reason.code ? 'bg-red-500 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>
                      {reason.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input aria-label="Note to the student" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} placeholder="Note to the student" className="min-h-11 min-w-0 flex-1 basis-56 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm text-white placeholder:text-zinc-500" />
                  <button type="button" disabled={busy || !code} onClick={() => void reject()} className="min-h-11 flex-none rounded-xl border border-red-500/50 px-4 text-sm font-semibold text-red-200 disabled:opacity-40">
                    Turn down
                  </button>
                </div>
              </div>
            </details>
          </div>
        </>
      )}
    </article>
  );
}
