'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { CALL_BELOW, FULL_SCORE, monthScore, pointsOff, scoreTone, STRIKE_LABELS, STRIKE_STATUS_LABELS, WARN_BELOW, type Strike, type StrikeKind } from '@/lib/punctuality';
import { Empty, missingTable, NeedsUpdate, Panel, Pill, Segmented, shortDate, Stat, useAdminId } from './kit';
import { ghostBtn, input, label } from './ui';
import { useToaster } from '@/components/ui/toast';

type Row = Strike & { profiles: { full_name: string; phone: string | null } | null };
type StudentLite = { id: string; full_name: string };
type Filter = 'all' | StrikeKind;

const telHref = (phone: string | null) => {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return `tel:+${digits.startsWith('0') ? `92${digits.slice(1)}` : digits}`;
};

/**
 * Riders › Scores: appeals to decide, this month's scores with students to
 * call, every time points were lost in the last 60 days, and adding by hand.
 */
export default function PunctualityTab({ canEdit }: { canEdit: boolean }) {
  const [supabase] = useState(() => createClient());
  const adminId = useAdminId(supabase);
  const [today] = useState(() => getPakistanDate());
  const [rows, setRows] = useState<Row[]>([]);
  const [students, setStudents] = useState<StudentLite[]>([]);
  const [ready, setReady] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const say = useToaster();

  const load = useCallback(async () => {
    const [strikeRes, studentRes] = await Promise.all([
      supabase
        .from('student_strikes')
        .select('id, student_id, strike_date, kind, points, note, status, appeal_reason, decision_note, created_at, profiles(full_name, phone)')
        .gt('strike_date', addDays(today, -60))
        .order('strike_date', { ascending: false })
        .limit(1000),
      supabase.from('profiles').select('id, full_name').eq('role', 'student').eq('status', 'active').order('full_name').limit(2000),
    ]);
    if (strikeRes.error) {
      setReady(missingTable(strikeRes.error.message) ? false : null);
      if (!missingTable(strikeRes.error.message)) setLoadError('Could not load the scores. Refresh to try again.');
      return;
    }
    setRows(((strikeRes.data ?? []) as unknown as Row[]).map((row) => ({ ...row, points: Number(row.points) })));
    setStudents((studentRes.data ?? []) as StudentLite[]);
    setReady(true);
  }, [supabase, today]);

  useEffect(() => {
    // Fetch on open; state updates happen after the network calls resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const byStudent = useMemo(() => {
    const map = new Map<string, { id: string; name: string; phone: string | null; strikes: Row[] }>();
    for (const row of rows) {
      const entry = map.get(row.student_id) ?? { id: row.student_id, name: row.profiles?.full_name ?? 'Student', phone: row.profiles?.phone ?? null, strikes: [] };
      entry.strikes.push(row);
      map.set(row.student_id, entry);
    }
    return [...map.values()]
      .map((entry) => ({ ...entry, score: monthScore(entry.strikes, today) }))
      .filter((entry) => entry.score < FULL_SCORE)
      .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
  }, [rows, today]);

  const appeals = rows.filter((row) => row.status === 'appealed');
  const toCall = byStudent.filter((entry) => entry.score < CALL_BELOW);
  const recent = rows.filter((row) => filter === 'all' || row.kind === filter);

  const decide = async (row: Row, status: 'forgiven' | 'kept', note: string) => {
    setBusy(row.id);
    const { error } = await supabase
      .from('student_strikes')
      .update({ status, decided_by: adminId, decided_at: new Date().toISOString(), decision_note: note.trim() || null })
      .eq('id', row.id);
    setBusy(null);
    if (error) {
      say('error', 'Could not save. Try again.');
      return;
    }
    setRows((list) => list.map((item) => (item.id === row.id ? { ...item, status, decision_note: note.trim() || null } : item)));
    say('ok', status === 'forgiven' ? `Forgiven. ${row.profiles?.full_name ?? 'The student'} sees it in My record.` : 'The points stay off.');
  };

  if (ready === false) return <NeedsUpdate what="Scores" />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Appeals waiting" value={appeals.length} tone={appeals.length ? 'text-amber-200' : 'text-white'} icon="flag" />
        <Stat label={`Under ${CALL_BELOW} (call)`} value={toCall.length} tone={toCall.length ? 'text-red-200' : 'text-white'} icon="phone" />
        <Stat label={`Under ${WARN_BELOW} (warned)`} value={byStudent.filter((entry) => entry.score < WARN_BELOW).length} icon="users" />
        <Stat label="Lost points this month" value={byStudent.length} icon="clock" />
      </div>

      {loadError && (
        <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {loadError}
        </p>
      )}

      <Panel id="appeals-title" eyebrow="Needs a decision" title="Appeals" hint="Forgiving gives the points back straight away.">
        {ready === null ? (
          <p className="text-sm text-zinc-500">Loading…</p>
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

      <Panel id="risk-title" eyebrow="This month" title="Scores" hint={`Everyone starts at ${FULL_SCORE} on the 1st. Under ${WARN_BELOW} the student is warned; under ${CALL_BELOW}, please call them.`}>
          {byStudent.length === 0 ? (
            <Empty>Everyone is still at {FULL_SCORE}.</Empty>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {byStudent.slice(0, 40).map((entry) => {
                const tel = telHref(entry.phone);
                return (
                  <li key={entry.id} className="flex items-center gap-3 py-3">
                    <span className={`ee-mono grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-semibold ${scoreTone(entry.score) === 'bad' ? 'bg-red-500/15 text-red-200' : scoreTone(entry.score) === 'warn' ? 'bg-amber-400/15 text-amber-200' : 'bg-zinc-800 text-zinc-200'}`}>
                      {entry.score}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{entry.name}</p>
                      <p className="truncate text-xs text-zinc-400">
                        {entry.strikes
                          .filter((s) => s.points > 0 && s.status !== 'forgiven' && s.strike_date.startsWith(today.slice(0, 7)))
                          .slice(0, 3)
                          .map((s) => `${STRIKE_LABELS[s.kind]} ${shortDate(s.strike_date)}`)
                          .join(' · ')}
                      </p>
                    </div>
                    {entry.score < CALL_BELOW && tel && (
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

      {canEdit && <AddStrike students={students} today={today} onAdded={(row) => setRows((list) => [row, ...list])} onNotice={(notice) => say(notice.tone, notice.text)} />}

      <Panel
        id="strikes-title"
        eyebrow="Last 60 days"
        title="Points lost"
        hint="Recorded automatically from the driver app, or added by hand."
        action={
          <Segmented<Filter>
            label="Filter"
            value={filter}
            onChange={setFilter}
            options={[
              { key: 'all', label: 'All' },
              { key: 'no_show', label: 'No-show' },
              { key: 'kept_waiting', label: 'Waiting' },
              { key: 'late_cancel', label: 'Late cancel' },
              { key: 'other', label: 'Other' },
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
                      {shortDate(row.strike_date)} · {STRIKE_LABELS[row.kind]} · <span className="ee-mono">{row.points > 0 ? `−${pointsOff(row)}` : 'Free'}</span>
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
                    <td className="ee-mono py-2.5 text-zinc-100">{row.points > 0 ? `−${pointsOff(row)}` : 'Free'}</td>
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
            {STRIKE_LABELS[row.kind]} · {shortDate(row.strike_date)} · −{pointsOff(row)} points{row.note ? ` · ${row.note}` : ''}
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
  const [kind, setKind] = useState<StrikeKind>('no_show');
  const [points, setPoints] = useState('1');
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
      onNotice({ tone: 'error', text: /duplicate|unique/i.test(error.message) ? 'That student already lost points for this on that day.' : 'Could not save. Try again.' });
      return;
    }
    onAdded({ ...(data as unknown as Row), points: Number((data as unknown as Row).points) });
    setNote('');
    onNotice({ tone: 'ok', text: 'Points taken off. The student sees it in My record and can appeal.' });
  };

  return (
    <Panel id="add-strike-title" eyebrow="By hand" title="Take points off" hint="For things the app can't see. Missing the return van costs nothing.">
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
          <select value={kind} onChange={(event) => {
              const next = event.target.value as StrikeKind;
              setKind(next);
              setPoints(next === 'no_show' ? '1' : '0.5');
            }} className={input}>
            {(['no_show', 'kept_waiting', 'other'] as StrikeKind[]).map((value) => (
              <option key={value} value={value}>
                {STRIKE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={label}>Points</span>
          <select value={points} onChange={(event) => setPoints(event.target.value)} className={input}>
            <option value="0.5">5</option>
            <option value="1">10</option>
          </select>
        </label>
        <label>
          <span className={label}>Note (student sees it)</span>
          <input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Driver called from the stop" className={input} />
        </label>
        <button type="button" disabled={!studentId || !date || saving} onClick={() => void save()} className="ee-btn ee-btn-primary">
          {saving ? 'Adding…' : 'Add'}
        </button>
      </div>
    </Panel>
  );
}
