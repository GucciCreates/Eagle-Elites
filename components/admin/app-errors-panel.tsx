'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addDays, getPakistanDate } from '@/lib/date/pakistan';
import { groupAppErrors, SOURCE_LABEL, type AppErrorRow } from '@/lib/admin/app-errors';
import { failText } from '@/lib/offline';
import { useToaster } from '@/components/ui/toast';
import { Empty, missingTable, NeedsUpdate, Panel, Pill } from './kit';
import { ghostBtn } from './ui';

const DAYS = 7;

/** Crashes riders, drivers, staff and visitors ran into this week (public.app_errors). */
export default function AppErrorsPanel() {
  const [supabase] = useState(createClient);
  const toast = useToaster();
  const [rows, setRows] = useState<AppErrorRow[] | null | 'missing'>(null);
  const [clearing, setClearing] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void supabase
      .from('app_errors')
      .select('error_day, source, message, hits, last_at, last_path')
      .gte('error_day', addDays(getPakistanDate(), -(DAYS - 1)))
      .order('last_at', { ascending: false })
      .limit(1000)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) setRows(missingTable(error.message) ? 'missing' : []);
        else setRows((data ?? []) as AppErrorRow[]);
      });
    return () => {
      live = false;
    };
  }, [supabase]);

  const groups = useMemo(() => (Array.isArray(rows) ? groupAppErrors(rows) : []), [rows]);
  const total = groups.reduce((sum, group) => sum + group.hits, 0);

  /** "Fixed": clears this error from the log; it comes back if it happens again. */
  const clear = async (source: AppErrorRow['source'], message: string) => {
    setClearing(message);
    const { error } = await supabase.from('app_errors').delete().eq('source', source).eq('message', message);
    setClearing(null);
    if (error) return toast('error', failText('Could not clear', error.message));
    setRows((list) => (Array.isArray(list) ? list.filter((row) => !(row.source === source && row.message === message)) : list));
    toast('ok', 'Cleared. It will show again if it happens again.');
  };

  return (
    <Panel
      id="app-errors-title"
      eyebrow={`Last ${DAYS} days`}
      title="App errors"
      hint="Crashes people ran into, so you hear before they call. Personal details are masked. Lost connections aren't counted."
      action={total > 0 ? <Pill tone={total >= 20 ? 'bad' : 'warn'}>{total} in all</Pill> : undefined}
    >
      {rows === null ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : rows === 'missing' ? (
        <NeedsUpdate what="The app error log" />
      ) : groups.length === 0 ? (
        <Empty>No errors this week.</Empty>
      ) : (
        <ul className="divide-y divide-white/5">
          {groups.slice(0, 20).map((group) => (
            <li key={`${group.source}-${group.message}`} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="break-words font-mono text-[13px] text-zinc-100">{group.message}</p>
                <p className="mt-1 text-xs text-zinc-500">
                  {SOURCE_LABEL[group.source]}
                  {group.lastPath ? ` · ${group.lastPath}` : ''} · last{' '}
                  {new Date(group.lastAt).toLocaleString('en-PK', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                  {group.days > 1 ? ` · on ${group.days} days` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Pill tone={group.hits >= 10 ? 'bad' : 'muted'}>
                  {group.hits}×
                </Pill>
                <button type="button" className={ghostBtn} disabled={clearing === group.message} onClick={() => void clear(group.source, group.message)}>
                  {clearing === group.message ? 'Clearing…' : 'Fixed'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
