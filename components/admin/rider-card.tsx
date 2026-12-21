'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon from '@/components/ui/icons';
import { vanStatus } from '@/components/admin/today-board';
import { monthLabel, Pill, pkr, PrivatePhoto } from '@/components/admin/kit';
import type { Route, Student } from '@/components/admin/dashboard-types';
import { addDays, getPakistanDate, getPakistanDateForWeekday, getPakistanWeekStart } from '@/lib/date/pakistan';
import { paddedTime } from '@/lib/dashboard/student';
import { formatCnic } from '@/lib/cnic';
import { feeDate, feeState } from '@/lib/fees';
import { bucketForKind, documentLabel, type StudentDocument } from '@/lib/onboarding/documents';
import StudentPhoto from '@/components/ui/student-photo';
import { normalizePkPhone } from '@/lib/phone';
import { monthScore, scoreTone, type Strike } from '@/lib/punctuality';
import { fetchMissedRiders, missedText, type MissedRider } from '@/lib/ops/riding';
import { dayLabel } from '@/lib/student/bookings';
import { rideStreak, type RideDay } from '@/lib/student/streak';

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? (value[0] ?? null) : (value ?? null));

type Van = { coaster_number: string; vehicle_type: string | null };
type Trip = { driver_id: string | null; driver_name: string | null; coasters: Van | Van[] | null };
type Day = { day_of_week: string; morning_departure: string | null; evening_departure: string | null; pickup_points: { name: string } | { name: string }[] | null };
type Receipt = { fee_month: string; amount_pkr: number; method: 'online' | 'cash'; paid_to: string | null; transaction_id: string | null; proof_path: string | null; status: 'pending' | 'accepted' | 'rejected' };
type Extra = {
  trip: Trip | null;
  events: Parameters<typeof vanStatus>[0];
  week: Day[];
  receipt: Receipt | null;
  payment: { fee_month: string; amount: number } | null;
  cnic: string | null;
  docs: StudentDocument[];
  score: number;
  streak: number;
  /** Set while the rider is flagged for booking and not coming. */
  missed: MissedRider | null;
  lastBooked: string | null;
};

/** Everything the office asks about one rider, in one request each. */
async function loadRider(supabase: SupabaseClient, id: string, canSeeCnic: boolean): Promise<Extra> {
  const today = getPakistanDate();
  const [trip, week, receipt, payment, strikes, rides, cnic, docs, missed, booked] = await Promise.all([
    supabase.from('daily_assignments').select('driver_id, driver_name, coasters(coaster_number, vehicle_type)').eq('student_id', id).eq('assignment_date', today).maybeSingle(),
    supabase.from('weekly_schedules').select('day_of_week, morning_departure, evening_departure, pickup_points(name)').eq('student_id', id).eq('week_start', getPakistanWeekStart()),
    supabase.from('fee_receipts').select('fee_month, amount_pkr, method, paid_to, transaction_id, proof_path, status').eq('student_id', id).order('created_at', { ascending: false }).limit(1),
    supabase.from('fee_payments').select('fee_month, amount').eq('student_id', id).order('fee_month', { ascending: false }).limit(1),
    supabase.from('student_strikes').select('strike_date, points, status').eq('student_id', id).gte('strike_date', addDays(today, -120)),
    supabase.from('daily_assignments').select('assignment_date, attendance_status').eq('student_id', id).gte('assignment_date', addDays(today, -120)).lte('assignment_date', today).limit(200),
    canSeeCnic ? supabase.from('student_cnics').select('cnic').eq('student_id', id).maybeSingle() : null,
    canSeeCnic ? supabase.from('student_documents').select('id, kind, path, status, reason').eq('student_id', id) : null,
    fetchMissedRiders(supabase),
    supabase.from('weekly_schedules').select('week_start, day_of_week').eq('student_id', id).order('week_start', { ascending: false }).limit(7),
  ]);
  const ride = (trip.data ?? null) as unknown as Trip | null;
  const events = ride?.driver_id ? await supabase.from('trip_events').select('driver_id, leg, kind, problem_type, created_at, resolved_at').eq('driver_id', ride.driver_id).eq('trip_date', today) : null;
  const strikeRows = ((strikes.data ?? []) as Pick<Strike, 'strike_date' | 'points' | 'status'>[]).map((row) => ({ ...row, points: Number(row.points) }));
  const rideDays = ((rides.data ?? []) as { assignment_date: string; attendance_status: RideDay['status'] }[]).map((row) => ({ date: row.assignment_date, status: row.attendance_status }));
  return {
    trip: ride,
    events: (events?.data ?? []) as Extra['events'],
    week: (week.data ?? []) as unknown as Day[],
    receipt: ((receipt.data ?? [])[0] as Receipt | undefined) ?? null,
    payment: ((payment.data ?? [])[0] as Extra['payment'] | undefined) ?? null,
    cnic: (cnic?.data as { cnic: string } | null)?.cnic ?? null,
    docs: (docs?.data ?? []) as StudentDocument[],
    score: monthScore(strikeRows, today),
    streak: rideStreak(rideDays, strikeRows, today),
    missed: missed.data.find((item) => item.id === id) ?? null,
    lastBooked: ((booked.data ?? []) as { week_start: string; day_of_week: string }[]).map((row) => getPakistanDateForWeekday(row.week_start, row.day_of_week)).sort().at(-1) ?? null,
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 text-xs text-zinc-400">{title}</h3>
      {children}
    </div>
  );
}
const box = 'rounded-xl border border-zinc-800 bg-zinc-950/60 p-3';

/** Some sign-ups never gave a name; show their email instead of a blank. */
export const riderName = (rider: Pick<Student, 'full_name' | 'email'>) => rider.full_name?.trim() || rider.email || 'No name';

/** Passport photo when on file, otherwise first letters of a name on a colour. */
export function RiderAvatar({ name, photoPath, big = false }: { name: string; photoPath?: string | null; big?: boolean }) {
  return <StudentPhoto name={name} path={photoPath} size={big ? 'lg' : 'sm'} rounded={photoPath ? 'portrait' : 'circle'} />;
}

/**
 * One rider's whole record. Docked beside the list on computers; slides up
 * from the bottom on phones. "Edit assignment" swaps in the edit form.
 */
export default function RiderCard({
  supabase,
  rider,
  department,
  canSeeMoney,
  canSeeCnic,
  canEdit = true,
  onClose,
  onSave,
  routes,
  startEditing,
}: {
  supabase: SupabaseClient;
  rider: Student;
  department: string | null;
  canSeeMoney: boolean;
  canSeeCnic: boolean;
  canEdit?: boolean;
  onClose: () => void;
  /** Saves the changes; false keeps the form open. */
  onSave: (changes: Pick<Student, 'institution' | 'route_id' | 'gender'>) => Promise<boolean>;
  routes: Route[];
  startEditing: boolean;
}) {
  const [extra, setExtra] = useState<Extra | null>(null);
  const [editing, setEditing] = useState(startEditing);
  const [form, setForm] = useState<Pick<Student, 'institution' | 'route_id' | 'gender'>>({ institution: rider.institution, route_id: rider.route_id, gender: rider.gender ?? null });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadRider(supabase, rider.id, canSeeCnic).then((value) => {
      if (!cancelled) setExtra(value);
    });
    return () => {
      cancelled = true;
    };
  }, [canSeeCnic, rider.id, supabase]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const name = riderName(rider);
  const phone = normalizePkPhone(rider.phone);
  const van = one(extra?.trip?.coasters);
  const status = extra?.trip ? vanStatus(extra.events) : null;
  const today = extra?.week.find((day) => day.day_of_week === new Date(`${getPakistanDate()}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }));
  const stop = one(today?.pickup_points)?.name ?? rider.pickup_area;
  const shortClock = (time: string | null) => (time ? paddedTime(time) : '—');
  const days = WEEK.filter((day) => day !== 'Saturday' || extra?.week.some((row) => row.day_of_week === day));
  const receipt = extra?.receipt ?? null;
  const fee = feeState(rider, getPakistanDate(), 0);
  const field = 'w-full min-h-11 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-sm text-white';

  return (
    <>
      <button type="button" aria-label="Close rider record" onClick={onClose} className="fixed inset-0 z-[45] bg-black/60 xl:hidden" />
      <section
        aria-labelledby="rider-card-title"
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl border border-zinc-800 bg-zinc-900 xl:sticky xl:inset-auto xl:top-4 xl:z-auto xl:max-h-[calc(100dvh-2rem)] xl:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
          <h2 id="rider-card-title" className="text-[15px] font-semibold text-white">
            {editing ? 'Edit assignment' : 'Rider record'}
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-1.5 grid h-9 w-9 place-items-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white">
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
            <RiderAvatar name={name} photoPath={rider.photo_path} big />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-white">{name}</p>
              <p className="truncate text-xs text-zinc-400">{[rider.gender && (rider.gender === 'female' ? 'Female' : 'Male'), rider.institution, department, rider.cnic_last4 && `#${rider.cnic_last4}`].filter(Boolean).join(' · ') || rider.email}</p>
            </div>
            <Pill tone={rider.status === 'active' ? 'good' : rider.status === 'pending' ? 'warn' : 'muted'}>{rider.status === 'active' ? 'Active rider' : (rider.status ?? 'Unknown')}</Pill>
          </div>

          {editing ? (
            <form
              id="rider-form"
              className="space-y-3.5"
              onSubmit={async (event) => {
                event.preventDefault();
                setSaving(true);
                const saved = await onSave(form);
                setSaving(false);
                if (saved) setEditing(false);
              }}
            >
              <label className="block text-xs text-zinc-400">
                Destination
                <input value={form.institution ?? ''} onChange={(event) => setForm({ ...form, institution: event.target.value })} placeholder="e.g. Bahria University, PIMS Hospital" className={`mt-1.5 ${field}`} />
              </label>
              <label className="block text-xs text-zinc-400">
                Route
                <select value={form.route_id ?? ''} onChange={(event) => setForm({ ...form, route_id: event.target.value || null })} className={`mt-1.5 ${field}`}>
                  <option value="">No route assigned</option>
                  {routes.map((route) => (
                    <option key={route.id} value={route.id}>
                      {route.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-zinc-400">
                Female / Male
                <select value={form.gender ?? ''} onChange={(event) => setForm({ ...form, gender: (event.target.value || null) as Student['gender'] })} className={`mt-1.5 ${field}`}>
                  <option value="">Not said yet</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </select>
              </label>
            </form>
          ) : !extra ? (
            <div className="grid gap-3" role="status" aria-label="Loading rider record">
              {[0, 1, 2].map((index) => (
                <span key={index} className="h-20 animate-pulse rounded-xl bg-zinc-800/60" />
              ))}
            </div>
          ) : (
            <>
              {extra.missed && (
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
                    <Icon name="flag" size={16} /> Books but doesn’t come
                  </p>
                  <p className="mt-1 text-sm text-amber-100/90">
                    {missedText(extra.missed)}.{extra.missed.answer ? ` They say they are ${extra.missed.answer === 'yes' ? 'still' : 'not'} riding.` : ''}
                  </p>
                </div>
              )}
              <Section title="Van today">
                <div className={box}>
                  {extra.trip ? (
                    <>
                      <p className="flex items-center justify-between gap-3 text-sm font-medium text-white">
                        <span>
                          <span className="ee-mono">{van?.coaster_number ?? 'Van not set'}</span>
                          {van?.vehicle_type && <span className="text-zinc-400"> · {van.vehicle_type}</span>}
                        </span>
                        {status && <Pill tone={status.tone === 'warn' ? 'muted' : status.tone}>{status.label}</Pill>}
                      </p>
                      <p className="mt-1.5 text-xs text-zinc-400">
                        Driver: {extra.trip.driver_name ?? 'not set'}
                        {stop && ` · Stop: ${stop}`}
                        {today?.morning_departure && ` (${shortClock(today.morning_departure)})`}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-zinc-400">No trip today{stop ? ` · Stop: ${stop}` : ''}</p>
                  )}
                </div>
              </Section>

              <Section title="This week">
                <ul className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                  {days.map((name) => {
                    const row = extra.week.find((day) => day.day_of_week === name);
                    const rides = row && (row.morning_departure || row.evening_departure);
                    return (
                      <li key={name} className={`rounded-lg border px-0.5 py-2 text-center ${rides ? 'border-zinc-700 bg-zinc-800' : 'border-dashed border-zinc-800'}`}>
                        <span className="block text-xs font-semibold text-white" aria-label={name}>
                          {name[0]}
                        </span>
                        {rides ? (
                          <span className="ee-mono mt-1 block text-[11.5px] leading-[1.45] text-zinc-400">
                            {shortClock(row.morning_departure)}
                            <br />
                            {shortClock(row.evening_departure)}
                          </span>
                        ) : (
                          <span className="mt-1 block text-[11.5px] leading-[2.9] text-zinc-500">Off</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-1.5 text-xs text-zinc-400">{extra.lastBooked && extra.lastBooked >= getPakistanDate() ? `Booked until ${dayLabel(extra.lastBooked)}` : 'Nothing booked ahead'}</p>
              </Section>

              {canSeeMoney && (
                <Section title="Fees">
                  {rider.status === 'active' && rider.fee_due_date && (
                    <p className="mb-2 text-sm text-zinc-200">
                      {fee.paidUntil ? `Paid until ${feeDate(fee.paidUntil, getPakistanDate())}. ` : ''}
                      {fee.owed > 0 ? `Due since ${feeDate(rider.fee_due_date, getPakistanDate())}.` : `Next fee ${feeDate(rider.fee_due_date, getPakistanDate())}.`}
                    </p>
                  )}
                  <div className={`${box} flex items-center gap-3`}>
                    {receipt?.proof_path && <PrivatePhoto key={receipt.proof_path} supabase={supabase} bucket="fee-receipts" path={receipt.proof_path} label={`${name}’s receipt`} />}
                    <div className="min-w-0 flex-1">
                      {receipt || extra.payment ? (
                        <>
                          <p className="text-sm font-medium text-white">
                            {monthLabel(receipt?.fee_month ?? extra.payment!.fee_month)} · <span className="ee-mono">{pkr(Number(receipt?.amount_pkr ?? extra.payment!.amount))}</span>
                          </p>
                          <p className="mt-0.5 truncate text-xs text-zinc-400">{receipt?.method === 'cash' ? `Cash to ${receipt.paid_to}` : receipt?.transaction_id ? `TXN ${receipt.transaction_id}` : 'Recorded by the office'}</p>
                        </>
                      ) : (
                        <p className="text-sm text-zinc-400">No payment on record</p>
                      )}
                    </div>
                    {receipt ? (
                      <Pill tone={receipt.status === 'accepted' ? 'good' : receipt.status === 'pending' ? 'warn' : 'bad'}>{receipt.status === 'accepted' ? 'Verified ✓' : receipt.status === 'pending' ? 'Checking' : 'Rejected'}</Pill>
                    ) : (
                      extra.payment && <Pill tone="good">Paid ✓</Pill>
                    )}
                  </div>
                </Section>
              )}

              {(rider.guardian_name || extra.cnic || extra.docs.length > 0) && (
                <Section title="Guardian and CNIC">
                  <div className={`${box} space-y-2 text-sm text-zinc-200`}>
                    {rider.guardian_name && (
                      <p className="break-words">
                        {rider.guardian_relation || 'Guardian'}: {rider.guardian_name}
                        {rider.guardian_phone && (
                          <>
                            {' · '}
                            <a href={`tel:${rider.guardian_phone}`} className="text-yellow-300 underline-offset-4 hover:underline">{rider.guardian_phone}</a>
                          </>
                        )}
                      </p>
                    )}
                    {extra.cnic && <p>CNIC <span className="ee-mono">{formatCnic(extra.cnic)}</span></p>}
                    {extra.docs.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {extra.docs.map((doc) => (
                          <PrivatePhoto key={doc.id} supabase={supabase} bucket={bucketForKind(doc.kind)} path={doc.path} label={`${documentLabel(doc.kind, rider.guardian_relation, 'Student’s')}, ${name}`} />
                        ))}
                      </div>
                    )}
                  </div>
                </Section>
              )}

              <Section title="Score this month">
                <span className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${{ good: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200', info: 'border-zinc-600 bg-zinc-800 text-zinc-200', warn: 'border-amber-400/30 bg-amber-400/10 text-amber-200', bad: 'border-red-400/30 bg-red-500/10 text-red-200' }[scoreTone(extra.score)]}`}>
                  <Icon name={extra.score === 100 ? 'check' : 'flag'} size={15} />
                  {extra.score} out of 100
                  {extra.streak > 0 && ` · ${extra.streak} clean ride${extra.streak === 1 ? '' : 's'} in a row`}
                </span>
              </Section>
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 border-t border-zinc-800 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {editing ? (
            <>
              <button type="submit" form="rider-form" disabled={saving} className="min-h-11 rounded-lg bg-yellow-400 px-3 text-sm font-semibold text-black disabled:opacity-60">
                {saving ? 'Saving…' : 'Save changes'}
              </button>
              <button type="button" onClick={() => setEditing(false)} className="min-h-11 rounded-lg border border-zinc-700 px-3 text-sm font-medium text-zinc-200 hover:border-zinc-500">
                Cancel
              </button>
            </>
          ) : (
            <>
              {phone ? (
                <a
                  href={`https://wa.me/${phone}?text=${encodeURIComponent(`Hello ${name}, this is Eagles Elite transport.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-yellow-400 px-3 text-sm font-semibold text-black"
                >
                  <Icon name="whatsapp" size={18} /> WhatsApp rider
                </a>
              ) : (
                <span className="grid min-h-11 place-items-center rounded-lg border border-dashed border-zinc-700 px-3 text-sm text-zinc-400">No phone number</span>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setForm({ institution: rider.institution, route_id: rider.route_id, gender: rider.gender ?? null });
                    setEditing(true);
                  }}
                  className="min-h-11 rounded-lg border border-zinc-700 px-3 text-sm font-medium text-zinc-200 hover:border-zinc-500"
                >
                  Edit assignment
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}
