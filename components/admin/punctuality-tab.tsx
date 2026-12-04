'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import {
  formatPoints,
  rollingPoints,
  STRIKE_LABELS,
  STRIKE_STATUS_LABELS,
  type Strike,
  type StrikeKind,
} from '@/lib/punctuality';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, Segmented, shortDate, Stat, useAdminId, Loading, LoadError, useRetry } from './kit';
import { ghostBtn, input, label } from './ui';

type Row = Strike & { profiles: { full_name: string; phone: string | null } | null };
type Pause = { id: string; student_id: string; start_date: string; end_date: string; reason: string | null; profiles: { full_name: string } | null };
type StudentLite = { id: string; full_name: string };
type Filter = 'all' | StrikeKind;

const telHref = (phone: string | null) => {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return `tel:+${digits.startsWith('0') ? `92${digits.slice(1)}` : digits}`;
};

/**
 * People › Punctuality: appeals to decide, students to call, every strike in
 * the last 60 days, seats paused automatically, and strikes added by hand.
 */
export default function PunctualityTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const { attempt, failed, fail, retry } = useRetry();
  const adminId = useAdminId(supabase);
  const [today] = useState(() => getPakistanDate());
  const [rows, setRows] = useState<Row[]>([]);
  const [pauses, setPauses] = useState<Pause[]>([]);
  const [students, setStudents] = useState<StudentLite[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    const [strikeRes, pauseRes, studentRes] = await Promise.all([
      supabase
        .from('student_strikes')
        .select('id, student_id, strike_date, kind, points, note, status, appeal_reason, decision_note, created_at, profiles(full_name, phone)')
        .gt('strike_date', addDays(today, -60))
        .order('strike_date', { ascending: false })
        .limit(1000),
      supabase
        .from('seat_pauses')
        .select('id, student_id, start_date, end_date, reason, profiles(full_name)')
        .like('reason', 'Paused automatically%')
        .gte('end_date', today)
        .order('start_date'),
      supabase.from('profiles').select('id, full_name').eq('role', 'student').eq('status', 'active').order('full_name').limit(2000),
    ]);
    if (strikeRes.error) {
      if (missingTable(strikeRes.error.message)) setReady(false);
      else fail();
      return;
    }
    setRows(((strikeRes.data ?? []) as unknown as Row[]).map((row) => ({ ...row, points: Number(row.points) })));
    setPauses(pauseRes.error ? [] : ((pauseRes.data ?? []) as unknown as Pause[]));
    setStudents((studentRes.data ?? []) as StudentLite[]);
    setReady(true);
  }, [supabase, today, fail]);

  useEffect(() => {
    // Fetch on open; state updates happen after the network calls resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, attempt]);

  const byStudent = useMemo(() => {
    const map = new Map<string, { id: string; name: string; phone: string | null; strikes: Row[] }>();
    for (const row of rows) {
      const entry = map.get(row.student_id) ?? { id: row.student_id, name: row.profiles?.full_name ?? 'Student', phone: row.profiles?.phone ?? null, strikes: [] };
      entry.strikes.push(row);
      map.set(row.student_id, entry);
    }
    return [...map.values()]
      .map((entry) => ({ ...entry, points: rollingPoints(entry.strikes, today) }))
      .filter((entry) => entry.points > 0)
      .sort((a, b) => b.points - a.points);
  }, [rows, today]);

  const appeals = rows.filter((row) => row.status === 'appealed');
  const toCall = byStudent.filter((entry) => entry.points >= 5);
  const recent = rows.filter((row) => filter === 'all' || row.kind === filter);

  const decide = async (row: Row, status: 'forgiven' | 'kept', note: string) => {
    setBusy(row.id);
    setNotice(null);
    const { error } = await supabase
      .from('student_strikes')
      .update({ status, decided_by: adminId, decided_at: new Date().toISOString(), decision_note: note.trim() || null })
      .eq('id', row.id);
    setBusy(null);
    if (error) {
      setNotice({ tone: 'error', text: 'Could not save. Try again.' });
      return;
    }
    setRows((list) => list.map((item) => (item.id === row.id ? { ...item, status, decision_note: note.trim() || null } : item)));
    setNotice({ tone: 'ok', text: status === 'forgiven' ? `Forgiven. ${row.profiles?.full_name ?? 'The student'} sees it in My record.` : 'Strike kept.' });
  };

  const endPause = async (pause: Pause) => {
    setBusy(pause.id);
    const end = pause.start_date > today ? null : today;
    const { error } = end
      ? await supabase.from('seat_pauses').update({ end_date: end }).eq('id', pause.id)
      : await supabase.from('seat_pauses').delete().eq('id', pause.id);
    setBusy(null);
    if (error) {
      setNotice({ tone: 'error', text: 'Could not change the pause.' });
      return;
    }
    setPauses((list) => list.filter((item) => item.id !== pause.id));
    setNotice({ tone: 'ok', text: `${pause.profiles?.full_name ?? 'Student'} can ride again${end ? ' from tomorrow' : ''}. Plan the day to add them back.` });
  };

  if (ready === false) return <NeedsUpdate what="Punctuality" />;
  if (failed) return <LoadError what="strikes" onRetry={retry} />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Appeals waiting" value={appeals.length} tone={appeals.length ? 'text-amber-200' : 'text-white'} icon="flag" />
        <Stat label="5+ strikes (call)" value={toCall.length} tone={toCall.length ? 'text-red-200' : 'text-white'} icon="phone" />
        <Stat label="Students with strikes" value={byStudent.length} icon="users" />
        <Stat label="Strikes, last 30 days" value={rows.filter((row) => row.strike_date > addDays(today, -30) && row.points > 0).length} icon="clock" />
      </div>

      {notice && (
        <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm ${notice.tone === 'error' ? 'bg-red-500/10 text-red-200' : 'bg-emerald-500/10 text-emerald-200'}`}>
          {notice.text}
        </p>
      )}

      <Panel id="appeals-title" eyebrow="Needs a decision" title="Appeals" hint="Forgiving a strike takes its points off straight away.">
        {ready === null ? (
          <Loading />
        ) : appeals.length === 0 ? (
          <Empty>No appeals waiting.</Empty>
        ) : (
          <ul className="grid gap-3">
            {appeals.map((row) => (
              <AppealItem key={row.id} row={row} busy={busy === row.id} canEdit={canEdit} onDecide={(status, note) => void decide(row, status, note)} />
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel id="risk-title" eyebrow="Rolling 30 days" title="Students with strikes" hint="5+ strikes: pause the seat for a week and call. Points fade after 30 days.">
          {byStudent.length === 0 ? (
            <Empty>Everyone is on time.</Empty>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {byStudent.slice(0, 40).map((entry) => {
                const tel = telHref(entry.phone);
                return (
                  <li key={entry.id} className="flex items-center gap-3 py-3">
                    <span className={`ee-mono grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-semibold ${entry.points >= 5 ? 'bg-red-500/15 text-red-200' : entry.points >= 3 ? 'bg-amber-400/15 text-amber-200' : 'bg-zinc-800 text-zinc-200'}`}>
                      {formatPoints(entry.points)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{entry.name}</p>
                      <p className="truncate text-xs text-zinc-400">
                        {entry.strikes
                          .filter((s) => s.points > 0 && s.status !== 'forgiven')
                          .slice(0, 3)
                          .map((s) => `${STRIKE_LABELS[s.kind]} ${shortDate(s.strike_date)}`)
                          .join(' · ')}
                      </p>
                    </div>
                    {entry.points >= 5 && tel && (
                      <a href={tel} className={ghostBtn}>
                        Call
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel id="paused-title" eyebrow="Automatic" title="Seats paused for no-shows" hint="Three no-shows in a row pause the seat for a week, starting the day after tomorrow.">
          {pauses.length === 0 ? (
            <Empty>No seats paused right now.</Empty>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {pauses.map((pause) => (
                <li key={pause.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-white">{pause.profiles?.full_name ?? 'Student'}</p>
                    <p className="text-xs text-zinc-400">
                      {shortDate(pause.start_date)} – {shortDate(pause.end_date)}
                    </p>
                  </div>
                  {canEdit && (
                    <button type="button" disabled={busy === pause.id} onClick={() => void endPause(pause)} className={ghostBtn}>
                      {pause.start_date > today ? 'Cancel pause' : 'End now'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {canEdit && <AddStrike students={students} today={today} onAdded={(row) => setRows((list) => [row, ...list])} onNotice={setNotice} />}

      <Panel
        id="strikes-title"
        eyebrow="Last 60 days"
        title="All strikes"
        hint="Recorded automatically from the driver app, or added by hand."
        action={
          <Segmented<Filter>
            label="Filter strikes"
            value={filter}
            onChange={setFilter}
            options={[
              { key: 'all', label: 'All' },
              { key: 'no_show', label: 'No-show' },
              { key: 'kept_waiting', label: 'Waiting' },
              { key: 'late_cancel', label: 'Late cancel' },
              { key: 'missed_return', label: 'Return' },
            ]}
          />
        }
      >
        {recent.length === 0 ? (
          <Empty>Nothing here.</Empty>
        ) : (
          <>
          <ul className="divide-y divide-zinc-800 sm:hidden">
            {recent.slice(0, 200).map((row) => (
              <li key={row.id} className="py-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-zinc-100">{row.profiles?.full_name ?? 'Student'}</p>
                    <p className="text-xs text-zinc-400">
                      {shortDate(row.strike_date)} · {STRIKE_LABELS[row.kind]} · <span className="ee-mono">{row.points > 0 ? formatPoints(row.points) : 'Free'}</span>
                    </p>
                    {row.note && <p className="text-xs text-zinc-500">{row.note}</p>}
                  </div>
                  <Pill tone={row.status === 'forgiven' ? 'good' : row.status === 'appealed' ? 'warn' : row.status === 'kept' ? 'bad' : 'muted'}>{STRIKE_STATUS_LABELS[row.status]}</Pill>
                </div>
                {canEdit && row.status !== 'forgiven' && row.points > 0 && (
                  <button type="button" disabled={busy === row.id} onClick={() => void decide(row, 'forgiven', 'Forgiven by the office')} className={`${ghostBtn} mt-2`}>
                    Forgive
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs uppercase text-zinc-500">
                <tr>
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Student</th>
                  <th className="pb-2">What</th>
                  <th className="pb-2">Points</th>
                  <th className="pb-2">Status</th>
                  {canEdit && <th className="pb-2" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {recent.slice(0, 200).map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap py-2.5 text-zinc-300">{shortDate(row.strike_date)}</td>
                    <td className="py-2.5 text-zinc-100">{row.profiles?.full_name ?? 'Student'}</td>
                    <td className="py-2.5 text-zinc-300">
                      {STRIKE_LABELS[row.kind]}
                      {row.note && <span className="block text-xs text-zinc-500">{row.note}</span>}
                    </td>
                    <td className="ee-mono py-2.5 text-zinc-100">{row.points > 0 ? formatPoints(row.points) : 'Free'}</td>
                    <td className="py-2.5">
                      <Pill tone={row.status === 'forgiven' ? 'good' : row.status === 'appealed' ? 'warn' : row.status === 'kept' ? 'bad' : 'muted'}>{STRIKE_STATUS_LABELS[row.status]}</Pill>
                    </td>
                    {canEdit && (
                      <td className="py-2.5 text-right">
                        {row.status !== 'forgiven' && row.points > 0 && (
                          <button type="button" disabled={busy === row.id} onClick={() => void decide(row, 'forgiven', 'Forgiven by the office')} className={ghostBtn}>
                            Forgive
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Panel>
    </div>
  );
}

function AppealItem({ row, busy, canEdit, onDecide }: { row: Row; busy: boolean; canEdit: boolean; onDecide: (status: 'forgiven' | 'kept', note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <li className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-white">{row.profiles?.full_name ?? 'Student'}</p>
          <p className="text-xs text-zinc-400">
            {STRIKE_LABELS[row.kind]} · {shortDate(row.strike_date)} · {formatPoints(row.points)} strike{row.note ? ` · ${row.note}` : ''}
          </p>
        </div>
        <Pill tone="warn">Appeal</Pill>
      </div>
      <p className="mt-3 rounded-xl bg-zinc-900 px-3 py-2 text-sm text-zinc-200">&ldquo;{row.appeal_reason}&rdquo;</p>
      {canEdit && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor={`note-${row.id}`}>
            Note for the student
          </label>
          <input id={`note-${row.id}`} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Note for the student (optional)" className={`${input} sm:flex-1`} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => onDecide('forgiven', note)} className="min-h-11 rounded-xl bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-200 disabled:opacity-50">
              Forgive
            </button>
            <button type="button" disabled={busy} onClick={() => onDecide('kept', note)} className="min-h-11 rounded-xl border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 disabled:opacity-50">
              Keep
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddStrike({ students, today, onAdded, onNotice }: { students: StudentLite[]; today: string; onAdded: (row: Row) => void; onNotice: (notice: { tone: 'ok' | 'error'; text: string }) => void }) {
  const [supabase] = useState(() => createClient());
  const [studentId, setStudentId] = useState('');
  const [date, setDate] = useState(today);
  const [kind, setKind] = useState<StrikeKind>('missed_return');
  const [points, setPoints] = useState('0.5');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const { data, error } = await supabase
      .from('student_strikes')
      .insert({ student_id: studentId, strike_date: date, kind, points: Number(points), note: note.trim() || null, auto: false })
      .select('id, student_id, strike_date, kind, points, note, status, appeal_reason, decision_note, created_at, profiles(full_name, phone)')
      .single();
    setSaving(false);
    if (error) {
      onNotice({ tone: 'error', text: /duplicate|unique/i.test(error.message) ? 'That student already has this kind of strike on that day.' : 'Could not add the strike.' });
      return;
    }
    onAdded({ ...(data as unknown as Row), points: Number((data as unknown as Row).points) });
    setNote('');
    onNotice({ tone: 'ok', text: 'Strike added. The student sees it in My record and can appeal.' });
  };

  return (
    <Panel id="add-strike-title" eyebrow="By hand" title="Add a strike" hint="For things the app can't see, like missing the return van.">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,2fr)_auto] xl:items-end">
        <label>
          <span className={label}>Student</span>
          <select value={studentId} onChange={(event) => setStudentId(event.target.value)} className={input}>
            <option value="">Choose…</option>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.full_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={label}>Date</span>
          <input type="date" value={date} max={today} onChange={(event) => setDate(event.target.value)} className={input} />
        </label>
        <label>
          <span className={label}>What happened</span>
          <select value={kind} onChange={(event) => setKind(event.target.value as StrikeKind)} className={input}>
            {(['missed_return', 'no_show', 'kept_waiting', 'other'] as StrikeKind[]).map((value) => (
              <option key={value} value={value}>
                {STRIKE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={label}>Points</span>
          <select value={points} onChange={(event) => setPoints(event.target.value)} className={input}>
            <option value="0.5">½</option>
            <option value="1">1</option>
          </select>
        </label>
        <label>
          <span className={label}>Note (student sees it)</span>
          <input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Not at campus at 4:30 PM" className={input} />
        </label>
        <button type="button" disabled={!studentId || !date || saving} onClick={() => void save()} className="ee-btn ee-btn-primary">
          {saving ? 'Adding…' : 'Add'}
        </button>
      </div>
    </Panel>
  );
}
