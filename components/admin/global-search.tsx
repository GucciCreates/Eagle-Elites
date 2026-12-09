'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useDialog } from '@/lib/ui/use-dialog';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { formatPoints, rollingPoints, type Strike } from '@/lib/punctuality';
import { Pill } from './kit';

export type SearchStudent = {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  status?: string;
  fee_status: string;
  institution: string | null;
  pickup_area?: string | null;
  routes?: { name: string };
  coaster_number?: string;
  driver_name?: string;
};
export type SearchDriver = { id: string; full_name: string; email: string; phone: string | null; usual_vehicle_id?: string | null; active: boolean };
export type SearchVan = { id: string; coaster_number: string; vehicle_type?: string; seat_capacity?: number; maintenance_status?: string };

type Hit =
  | { kind: 'student'; id: string; title: string; sub: string; item: SearchStudent }
  | { kind: 'driver'; id: string; title: string; sub: string; item: SearchDriver }
  | { kind: 'van'; id: string; title: string; sub: string; item: SearchVan };

const ICON: Record<Hit['kind'], IconName> = { student: 'user', driver: 'car', van: 'van' };
const digits = (value: string) => value.replace(/\D/g, '');
const telHref = (phone: string) => {
  const d = digits(phone);
  return d.startsWith('92') ? `tel:+${d}` : d.startsWith('0') ? `tel:+92${d.slice(1)}` : `tel:${phone}`;
};

/** Ranks people and vans for a query: name start, then word start, then anywhere (and phone digits). */
export function searchAll(query: string, students: SearchStudent[], drivers: SearchDriver[], vans: SearchVan[]): Hit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const qDigits = digits(q);
  const score = (...fields: (string | null | undefined)[]) => {
    let best = 0;
    for (const raw of fields) {
      const field = (raw ?? '').toLowerCase();
      if (!field) continue;
      if (field.startsWith(q)) best = Math.max(best, 3);
      else if (field.split(/\s+/).some((word) => word.startsWith(q))) best = Math.max(best, 2);
      else if (field.includes(q)) best = Math.max(best, 1);
      if (qDigits.length >= 4 && digits(field).includes(qDigits)) best = Math.max(best, 2);
    }
    return best;
  };
  const hits: (Hit & { score: number })[] = [];
  for (const s of students) {
    const value = score(s.full_name, s.email, s.phone, s.institution, s.pickup_area);
    if (value) hits.push({ kind: 'student', id: s.id, title: s.full_name, sub: [s.institution, s.routes?.name].filter(Boolean).join(' · ') || s.email, item: s, score: value });
  }
  for (const d of drivers) {
    const value = score(d.full_name, d.email, d.phone);
    if (value) hits.push({ kind: 'driver', id: d.id, title: d.full_name, sub: `Driver${d.active ? '' : ' · inactive'}`, item: d, score: value });
  }
  for (const v of vans) {
    const value = score(v.coaster_number, v.vehicle_type);
    if (value) hits.push({ kind: 'van', id: v.id, title: `Van ${v.coaster_number}`, sub: [v.vehicle_type, v.seat_capacity ? `${v.seat_capacity} seats` : null].filter(Boolean).join(' · ') || 'Vehicle', item: v, score: value });
  }
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 12);
}

/** Header search: find a student, driver or van and see the key facts in one place. */
export default function GlobalSearch({
  supabase,
  students,
  drivers,
  vans,
  onOpenTab,
}: {
  supabase: SupabaseClient;
  students: SearchStudent[];
  drivers: SearchDriver[];
  vans: SearchVan[];
  onOpenTab: (tab: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Hit | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hits = useMemo(() => searchAll(query, students, drivers, vans), [query, students, drivers, vans]);

  const close = () => {
    setOpen(false);
    setPicked(null);
    setQuery('');
  };
  const dialog = useRef<HTMLDivElement>(null);
  useDialog(open, dialog, close, input);
  const go = (tab: string) => {
    close();
    onOpenTab(tab);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search students, drivers and vans"
        className="flex h-9 items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
      >
        <Icon name="search" size={16} />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden rounded border border-zinc-600 px-1 text-[10px] text-zinc-400 lg:inline">/</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/60 px-4 pt-[10vh] backdrop-blur-sm" onClick={close}>
          <div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            onClick={(event) => event.stopPropagation()}
            className="ee-enter w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-zinc-800 px-4">
              <Icon name="search" size={18} className="shrink-0 text-zinc-500" />
              <input
                ref={input}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPicked(null);
                }}
                placeholder="Name, phone, email or van number"
                aria-label="Search"
                className="min-h-14 flex-1 bg-transparent text-base text-white outline-none placeholder:text-zinc-500"
              />
              <button type="button" onClick={close} aria-label="Close search" className="grid h-9 w-9 place-items-center rounded-lg text-zinc-400 hover:bg-white/[0.06]">
                <Icon name="close" size={18} />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {picked ? (
                <Detail hit={picked} supabase={supabase} onBack={() => setPicked(null)} onOpenTab={go} />
              ) : query.trim().length < 2 ? (
                <p className="px-3 py-6 text-center text-sm text-zinc-500">Type at least 2 letters.</p>
              ) : hits.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-zinc-500">Nobody found for &ldquo;{query.trim()}&rdquo;.</p>
              ) : (
                <ul>
                  {hits.map((hit) => (
                    <li key={`${hit.kind}:${hit.id}`}>
                      <button type="button" onClick={() => setPicked(hit)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-white/[0.05]">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-zinc-800 text-zinc-300">
                          <Icon name={ICON[hit.kind]} size={17} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">{hit.title}</span>
                          <span className="block truncate text-xs text-zinc-400">{hit.sub}</span>
                        </span>
                        <Icon name="arrow-right" size={15} className="shrink-0 text-zinc-500" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-zinc-800 py-2 last:border-0">
      <dt className="text-sm text-zinc-400">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm font-medium text-white">{children}</dd>
    </div>
  );
}

function Detail({ hit, supabase, onBack, onOpenTab }: { hit: Hit; supabase: SupabaseClient; onBack: () => void; onOpenTab: (tab: string) => void }) {
  const [points, setPoints] = useState<number | null>(null);
  const studentId = hit.kind === 'student' ? hit.id : null;

  useEffect(() => {
    if (!studentId) return;
    const today = getPakistanDate();
    void supabase
      .from('student_strikes')
      .select('strike_date, points, status')
      .eq('student_id', studentId)
      .gte('strike_date', addDays(today, -30))
      .then(({ data, error }) => {
        if (!error) setPoints(rollingPoints(((data ?? []) as Strike[]).map((row) => ({ ...row, points: Number(row.points) })), today));
      });
  }, [studentId, supabase]);

  const phone = hit.kind === 'van' ? null : hit.item.phone ?? null;

  return (
    <div className="p-2">
      <button type="button" onClick={onBack} className="mb-2 flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-zinc-400 hover:text-white">
        <Icon name="arrow-left" size={15} /> Results
      </button>
      <div className="flex items-center gap-3 px-2">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-yellow-400/10 text-yellow-300">
          <Icon name={ICON[hit.kind]} size={20} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-white">{hit.title}</p>
          <p className="truncate text-sm text-zinc-400">{hit.sub}</p>
        </div>
      </div>

      <dl className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3">
        {hit.kind === 'student' && (
          <>
            <Fact label="Status">{hit.item.status ?? '—'}</Fact>
            <Fact label="Fee">
              <Pill tone={hit.item.fee_status === 'paid' ? 'good' : 'bad'}>{hit.item.fee_status === 'paid' ? 'Paid' : 'Unpaid'}</Pill>
            </Fact>
            <Fact label="Record (30 days)">
              {points === null ? '…' : <Pill tone={points === 0 ? 'good' : points >= 3 ? 'bad' : 'warn'}>{points === 0 ? 'Clean' : `${formatPoints(points)} strikes`}</Pill>}
            </Fact>
            <Fact label="Route">{hit.item.routes?.name ?? 'Not set'}</Fact>
            <Fact label="Pickup area">{hit.item.pickup_area ?? '—'}</Fact>
            <Fact label="Van today">{hit.item.coaster_number ? `${hit.item.coaster_number}${hit.item.driver_name ? ` · ${hit.item.driver_name}` : ''}` : '—'}</Fact>
            <Fact label="Email">{hit.item.email}</Fact>
          </>
        )}
        {hit.kind === 'driver' && (
          <>
            <Fact label="Status">
              <Pill tone={hit.item.active ? 'good' : 'muted'}>{hit.item.active ? 'Active' : 'Inactive'}</Pill>
            </Fact>
            <Fact label="Email">{hit.item.email}</Fact>
          </>
        )}
        {hit.kind === 'van' && (
          <>
            <Fact label="Type">{hit.item.vehicle_type ?? '—'}</Fact>
            <Fact label="Seats">{hit.item.seat_capacity ?? '—'}</Fact>
            <Fact label="Condition">
              <Pill tone={!hit.item.maintenance_status || hit.item.maintenance_status === 'active' ? 'good' : 'warn'}>{hit.item.maintenance_status ?? 'active'}</Pill>
            </Fact>
          </>
        )}
        {phone && <Fact label="Phone">{phone}</Fact>}
      </dl>

      <div className="mt-3 flex flex-wrap gap-2">
        {phone && (
          <a href={telHref(phone)} className="flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/25">
            <Icon name="phone" size={15} /> Call
          </a>
        )}
        {hit.kind === 'student' && (
          <>
            <button type="button" onClick={() => onOpenTab('students')} className="min-h-10 rounded-xl border border-zinc-700 px-3 text-sm font-medium text-zinc-200 hover:border-zinc-500">
              Open in Students
            </button>
            <button type="button" onClick={() => onOpenTab('punctuality')} className="min-h-10 rounded-xl border border-zinc-700 px-3 text-sm font-medium text-zinc-200 hover:border-zinc-500">
              Punctuality
            </button>
          </>
        )}
        {hit.kind === 'driver' && (
          <button type="button" onClick={() => onOpenTab('performance')} className="min-h-10 rounded-xl border border-zinc-700 px-3 text-sm font-medium text-zinc-200 hover:border-zinc-500">
            Performance
          </button>
        )}
        {hit.kind === 'van' && (
          <button type="button" onClick={() => onOpenTab('vehicles')} className="min-h-10 rounded-xl border border-zinc-700 px-3 text-sm font-medium text-zinc-200 hover:border-zinc-500">
            Open in Vehicles
          </button>
        )}
      </div>
    </div>
  );
}
