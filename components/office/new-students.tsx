'use client';

import { useCallback, useEffect, useMemo, useState, type ButtonHTMLAttributes } from 'react';
import PrivatePhoto from '@/components/office/private-photo';
import Icon, { IconTile } from '@/components/ui/icons';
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
  query?: string;
  routeFilter?: string;
  onClearFilters?: () => void;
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
  if (!iso) return { text: 'Not submitted', tone: 'text-[var(--p-mute)]' };
  const hours = (Date.now() - parseDbTime(iso).getTime()) / 36e5;
  const text = hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min` : hours < 48 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} days`;
  return { text: `Waiting ${text}`, tone: hours > 24 ? 'border-[var(--p-bad)]/20 bg-[var(--p-bad-soft)] text-[var(--p-bad)]' : hours > 12 ? 'border-[var(--p-sun)]/40 bg-[var(--p-sun-soft)] text-[var(--p-sun-ink)]' : 'border-[var(--p-good)]/20 bg-[var(--p-good-soft)] text-[var(--p-good-ink)]' };
}

/**
 * New students: check each CNIC photo, then approve with the first
 * riding day (which is also the student's fee day), or ask for single photos
 * again. The student keeps their place either way.
 */
export default function NewStudents({ applications, onDecided, routes, groups, canDecide, query = '', routeFilter = '', onClearFilters, onWhatsApp, onActivity }: Props) {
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

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    return [...applications]
      .filter((app) => {
        if (routeFilter && app.requested_route_id !== routeFilter) return false;
        if (!needle) return true;
        const routeName = routes.find((r) => r.id === app.requested_route_id)?.name ?? '';
        const stopName = (app.pickup_point_id && points[app.pickup_point_id]) || app.pickup_area || '';
        const cnic = cnics[app.id] ?? '';
        const haystack = `${app.full_name} ${app.phone} ${app.email} ${app.institution} ${app.payment_reference ?? ''} ${routeName} ${stopName} ${cnic}`.toLowerCase();
        if (haystack.includes(needle)) return true;
        return Boolean(digits && (`${app.phone}${cnic}`).replace(/\D/g, '').includes(digits));
      })
      .sort((a, b) => (a.applied_at ?? '').localeCompare(b.applied_at ?? ''));
  }, [applications, cnics, points, query, routeFilter, routes]);
  const hasFilter = Boolean(query.trim() || routeFilter);

  return (
    <section aria-labelledby="waiting">
      <div className="mb-5">
        <h2 id="waiting" className="text-[22px] font-bold tracking-[-0.025em]">Waiting for approval</h2>
        <p className="mt-0.5 text-[15px] tabular-nums text-[var(--p-mute)]">
          {hasFilter ? `Showing ${filtered.length} of ${applications.length}` : `${applications.length} to check`} · oldest first
        </p>
        {!canDecide && <p className="mt-3 rounded-xl border border-[var(--p-sun)]/40 bg-[var(--p-sun-soft)] px-4 py-3 text-sm text-[var(--p-sun-ink)]">CNIC photos are private. Operations staff or the owner check them and approve.</p>}
      </div>
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] px-6 py-14 text-center shadow-[var(--e-1)]">
          <IconTile name={hasFilter ? 'search' : 'clipboard'} className="mx-auto" />
          <p className="mt-4 text-[17px] font-semibold tracking-[-0.015em]">
            {hasFilter ? 'No matching students' : 'No new students to check'}
          </p>
          {hasFilter && onClearFilters && (
            <button type="button" onClick={onClearFilters} className="ee-btn ee-btn-secondary mt-4">
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((app) => (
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
    </section>
  );
}

/** Two letters to find a card by. */
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

const PILL = 'inline-flex min-h-7 items-center rounded-full border px-2.5 text-[13px] font-medium tabular-nums';
const PLAIN = 'border-[var(--p-line)] bg-[var(--p-inset)] text-[var(--p-ink)]';
const FIELD = 'mt-1.5 min-h-11 w-full rounded-xl border border-[var(--p-line-strong)] bg-[var(--p-card)] px-3 text-[15px] text-[var(--p-ink)] outline-none! focus:border-yellow-600 focus:ring-4 focus:ring-yellow-400/20';

/** The two answers to a photo. Quiet until picked, then in the colour of the answer. */
function MarkButton({ on, tone, ...props }: { on: boolean; tone: 'good' | 'bad' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const picked = tone === 'good' ? 'border-[var(--p-good)] bg-[var(--p-good-soft)] text-[var(--p-good-ink)]' : 'border-[var(--p-bad)] bg-[var(--p-bad-soft)] text-[var(--p-bad)]';
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`min-h-11 rounded-xl border px-2 text-sm font-semibold disabled:opacity-50 ${on ? picked : 'border-[var(--p-line-strong)] bg-[var(--p-card)] text-[var(--p-ink)] hover:border-[var(--p-mute)] hover:bg-[var(--p-bg)]'}`}
      {...props}
    />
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

  return (
    <article aria-label={app.full_name} className="overflow-hidden rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] shadow-[var(--e-2)]">
      {/* Who it is */}
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 p-4 sm:p-6 sm:pb-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--p-river-soft)] text-sm font-bold text-[var(--p-river)]">{initials(app.full_name)}</span>
          <div className="min-w-0">
            <h3 className="text-[18px] font-bold leading-6 tracking-[-0.02em] [overflow-wrap:anywhere]">{app.full_name}</h3>
            <p className="truncate text-sm text-[var(--p-mute)]">{app.email}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className={`${PILL} ${app.applied_at ? wait.tone : `${PLAIN} ${wait.tone}`}`}>{wait.text}</span>
          {app.gender && <span className={`${PILL} ${PLAIN}`}>{app.gender === 'female' ? 'Female' : 'Male'}</span>}
          {app.user_type === 'faculty' && <span className={`${PILL} ${PLAIN}`}>Faculty / staff</span>}
          {app.waitlisted && <span className={`${PILL} border-[var(--p-sun)]/40 bg-[var(--p-sun-soft)] text-[var(--p-sun-ink)]`}>Waitlist: route is full</span>}
          {(app.resubmission_count ?? 0) > 0 && <span className={`${PILL} border-[var(--p-river)]/20 bg-[var(--p-river-soft)] text-[var(--p-river)]`}>Applied again ×{app.resubmission_count}</span>}
        </div>
      </header>

      <dl className="grid gap-x-6 gap-y-3 px-4 pb-5 text-[15px] min-[340px]:grid-cols-2 sm:gap-y-4 sm:px-6 sm:pb-6 lg:grid-cols-3">
        {facts
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name} className="min-w-0">
              <dt className="text-[13px] text-[var(--p-mute)]">{name}</dt>
              <dd className="mt-0.5 break-words font-medium tabular-nums">{value}</dd>
            </div>
          ))}
      </dl>

      {canDecide && (
        <>
          {docs === null ? (
            <p className="border-t border-[var(--p-line)] px-4 py-5 text-sm text-[var(--p-mute)] sm:px-6">Loading photos…</p>
          ) : docs.length === 0 ? null : (
            /* The photos: the student’s in the first row, the guardian’s in the second. */
            <ul aria-label="Photos" className="grid gap-x-4 gap-y-5 border-t border-[var(--p-line)] p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
              {ALL_KINDS.map((kind) => {
                const doc = docs.find((row) => row.kind === kind);
                if (!doc && kind === 'uni_card') return null;
                const label = documentLabel(kind, app.guardian_relation, 'Student’s');
                const mark = doc && markOf(doc);
                return (
                  <li key={kind} className="min-w-0">
                    <p className={`flex items-center ${doc ? 'mb-2' : 'sm:mb-2'} justify-between gap-2 text-sm font-semibold`}>
                      {label}
                      {doc?.status === 'accepted' ? <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--p-good-ink)]"><Icon name="check" size={14} strokeWidth={2.4} /> Accepted</span> : doc && resent && <span className="text-[13px] font-medium text-[var(--p-sun-ink)]">New photo</span>}
                      {!doc && <span className="font-medium text-[var(--p-mute)] sm:hidden">Not sent</span>}
                    </p>
                    {/* Its edge answers at a glance: green is fine, red goes back. */}
                    <div className={`overflow-hidden rounded-xl border bg-[var(--p-inset)] transition-colors ${doc ? 'h-48 [&_img]:h-48' : 'h-48 border-dashed max-sm:hidden'} ${mark?.again ? 'border-[var(--p-bad)]' : mark || doc?.status === 'accepted' ? 'border-[var(--p-good)]' : 'border-[var(--p-line)]'}`}>
                      {doc ? <PrivatePhoto key={doc.path} supabase={supabase} bucket={bucketForKind(kind)} path={doc.path} label={`${label}, ${app.full_name}`} big /> : <span className="grid h-full place-items-center text-sm text-[var(--p-mute)]">Not sent</span>}
                    </div>
                    {doc && (
                      <>
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <MarkButton tone="good" on={mark?.again === false} aria-label={`${label}: looks good`} disabled={busy} onClick={() => setMark(doc, { again: false })}>Looks good</MarkButton>
                          <MarkButton tone="bad" on={Boolean(mark?.again)} aria-label={`${label}: ask again`} disabled={busy} onClick={() => setMark(doc, { again: true, reason: '' })}>Ask again</MarkButton>
                        </div>
                        {mark?.again && (
                          <select aria-label={`What is wrong with ${label}`} value={mark.reason} onChange={(event) => setMark(doc, { again: true, reason: event.target.value })} className={`${FIELD} ee-select`}>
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

          {/* What to do with it */}
          <div className="border-t border-[var(--p-line)] bg-[var(--p-bg)] px-4 pb-2 pt-4 sm:px-6 sm:pt-5">
            {error && (
              <p role="alert" className="mb-4 rounded-xl border border-[var(--p-bad)]/20 bg-[var(--p-bad-soft)] px-4 py-3 text-sm text-[var(--p-bad)]">
                {error}
              </p>
            )}
            {again.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[15px]">The student only retakes {again.length === 1 ? 'this photo' : 'these photos'} and keeps their place.</p>
                <button type="button" disabled={busy} onClick={() => void askAgain()} className="ee-btn ee-btn-bad max-sm:w-full">
                  {busy ? 'Sending…' : `Ask for ${again.length} photo${again.length === 1 ? '' : 's'} again`}
                </button>
              </div>
            ) : docs && !complete ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[15px]">{docs.length === 0 ? 'No photos sent yet.' : `${photosIn(docs)} of ${REQUIRED_KINDS.length} photos sent.`} <span className="text-[var(--p-mute)]">All {REQUIRED_KINDS.length} are needed to approve.</span></p>
                <button type="button" disabled={busy} onClick={() => void askForPhotos()} className="ee-btn ee-btn-primary max-sm:w-full">
                  {busy ? 'Sending…' : 'Ask for the photos'}
                </button>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-end">
                <label className="text-[13px] font-medium text-[var(--p-mute)]">
                  Route
                  <select value={routeId} onChange={(event) => setRouteId(event.target.value)} className={`${FIELD} ee-select`}>
                    <option value="">Pick a route</option>
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[13px] font-medium text-[var(--p-mute)]">
                  First day they can ride
                  <input type="date" min={today} value={start} onChange={(event) => setStart(event.target.value)} className={FIELD} />
                </label>
                <button type="button" disabled={busy || !docs || !routeId || !start || start < today} onClick={() => void approve()} className="ee-btn ee-btn-good min-h-11 px-8">
                  {busy ? 'Approving…' : 'Approve'}
                </button>
                {start && <p className="text-[13px] leading-5 text-[var(--p-mute)] sm:col-span-3">First fee due {feeDate(start, today)}, then every month on that date. The app doesn’t track the {formatPkr(RESERVE_FEE)} reserve fee.</p>}
              </div>
            )}
            <details className="ee-fold group mt-2 text-sm [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg font-medium text-[var(--p-mute)] transition-colors hover:text-[var(--p-ink)]">
                Something else is wrong
                <Icon name="plus" size={16} className="transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <div className="space-y-3 pb-3 pt-1">
                <div className="flex flex-wrap gap-2">
                  {REJECTION_REASONS.map((reason) => (
                    <button key={reason.code} type="button" aria-pressed={code === reason.code} onClick={() => setCode(reason.code)} className={`min-h-11 rounded-full border px-4 text-sm font-medium ${code === reason.code ? 'border-[var(--p-bad)] bg-[var(--p-bad-soft)] text-[var(--p-bad)]' : 'border-[var(--p-line-strong)] bg-[var(--p-card)] hover:border-[var(--p-mute)]'}`}>
                      {reason.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input aria-label="Note to the student" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} placeholder="Note to the student" className={`${FIELD} !mt-0 min-w-0 flex-1 basis-56 placeholder:text-[#66707a]`} />
                  <button type="button" disabled={busy || !code} onClick={() => void reject()} className="ee-btn ee-btn-secondary min-h-11 flex-none !text-[var(--p-bad)]">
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
