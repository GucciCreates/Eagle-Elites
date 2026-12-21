'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from '@/components/ui/icons';
import { useToaster } from '@/components/ui/toast';
import { adminApi, type AdminApiResult } from '@/lib/admin/api';
import { findHeader, LISTS, listOf, MAX_CELL, setCells, templateCsv, templateName, type List, type ListKey, type Lists } from '@/lib/import/lists';
import { key, readGrid, type Grid } from '@/lib/import/parse';
import { questionsText, type Change, type Counts, type Preview, type Problem, type Question } from '@/lib/import/plan';
import { NeedsUpdate, Panel, Pill, shortDate, timeOf } from './kit';
import { card, ghostBtn, input, primaryBtn } from './ui';

type Last = { id: string; at: string; summary: Summary };
type Summary = { counts?: Counts; riders_saved?: number; rides?: number; first?: string | null; last?: string | null; questions?: number };
type Answer = AdminApiResult<{ ready: boolean; last?: Last | null; preview?: Preview; fingerprint?: string; summary?: Summary; left?: number }>;
type Loaded = { grid: Grid; from: string };
/** What was pasted. The dashboard holds it, so it stays while the office looks at another page; never saved on the computer. */
export type PastedLists = Partial<Record<ListKey, Loaded>>;

const ask = (body?: unknown) => adminApi<{ ready: boolean }>('/api/admin/import', body === undefined ? {} : { body }) as Promise<Answer>;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const rowsIn = (list: List, grid: Grid) => grid.slice(findHeader(list, grid).index + 1).filter((row) => row.some(Boolean)).length;
const joined = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
const spotOf = (item: { list: ListKey; row: number | null; column: string | null }) => `${item.list}:${item.row}:${item.column}`;

/** "4 universities, 20 vans and 300 riders" */
function savedWords(counts: Counts | undefined): string {
  if (!counts) return 'Lists';
  return joined(LISTS.flatMap((list) => {
    const changed = (counts[list.key]?.new ?? 0) + (counts[list.key]?.change ?? 0);
    return changed ? [plural(changed, list.one, list.many)] : [];
  })) || 'Small changes';
}

/**
 * Setup › Import lists: the office pastes its Excel lists, sees what is new,
 * what changes and what is wrong, then saves all of it or nothing.
 */
export default function ImportTab({ lists, onLists: setLists, onChanged, onOpenTab }: { lists: PastedLists; onLists: (lists: PastedLists) => void; onChanged: () => void; onOpenTab: (tab: string) => void }) {
  const say = useToaster();
  const [open, setOpen] = useState<ListKey | null>(() => (Object.keys(lists).length ? null : 'universities'));
  const [state, setState] = useState<{ ready: boolean; last: Last | null } | null>(null);
  const [check, setCheck] = useState<{ preview: Preview; fingerprint: string } | null>(null);
  const [fixes, setFixes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'' | 'check' | 'save' | 'undo'>('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Last | null>(null);
  const results = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const answer = await ask();
    if (!answer.ok) return setError(answer.error);
    setState({ ready: answer.ready, last: answer.last ?? null });
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Closing the page would lose the pasted rows, or hide how the save ended.
  const unsaved = Object.keys(lists).length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const keep = (next: PastedLists) => {
    setLists(next);
    setCheck(null);
    setFixes({});
    setError('');
  };
  const put = (list: ListKey, loaded: Loaded | null) => {
    const next = { ...lists };
    if (loaded) next[list] = loaded;
    else delete next[list];
    keep(next);
    setSaved(null);
  };

  const runCheck = async () => {
    // Answers and corrections typed below go into the lists first.
    const next: PastedLists = { ...lists };
    for (const item of [...(check?.preview.problems ?? []), ...(check?.preview.questions ?? [])]) {
      const value = fixes[spotOf(item)];
      if (value === undefined || !item.column || item.row === null || !next[item.list]) continue;
      const rows = 'also' in item ? [item.row, ...item.also] : [item.row];
      next[item.list] = { ...next[item.list]!, grid: setCells(item.list, next[item.list]!.grid, rows, item.column, value) };
    }
    setLists(next);
    setBusy('check');
    setError('');
    const answer = await ask({ action: 'check', lists: gridsOf(next) });
    setBusy('');
    if (!answer.ok) return setError(answer.error);
    if (!answer.ready || !answer.preview) return setState({ ready: false, last: null });
    setFixes({});
    setOpen(null);
    setCheck({ preview: answer.preview, fingerprint: answer.fingerprint ?? '' });
    window.setTimeout(() => results.current?.focus(), 50);
  };

  const save = async () => {
    if (!check) return;
    setBusy('save');
    setError('');
    const before = state?.last?.id ?? null;
    let answer = await ask({ action: 'save', lists: gridsOf(lists), fingerprint: check.fingerprint });
    // The connection dropped while waiting: look whether it went through.
    if (!answer.ok && /connection|request failed/i.test(answer.error)) {
      const now = await ask();
      if (now.ok && now.last && now.last.id !== before) answer = now;
      else if (!now.ok) answer = { ok: false, error: 'The connection dropped, so it isn’t clear whether it was saved. Reload this page to see: the last import shows at the top.' };
    }
    setBusy('');
    if (!answer.ok) return setError(answer.error);
    keep({});
    setState({ ready: true, last: answer.last ?? null });
    setSaved(answer.last ?? null);
    onChanged();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const undo = async (id: string) => {
    setBusy('undo');
    setError('');
    const answer = await ask({ action: 'undo', id });
    setBusy('');
    if (!answer.ok) return setError(answer.error);
    setSaved(null);
    setCheck(null);
    setState({ ready: true, last: answer.last ?? null });
    onChanged();
    say('ok', answer.left ? `Undone. ${plural(answer.left, 'thing', 'things')} changed since the import stayed as they are.` : 'Undone. Everything is as it was before the import.');
  };

  if (state && !state.ready) return <NeedsUpdate what="Importing lists" />;
  const total = LISTS.reduce((sum, list) => sum + (lists[list.key] ? rowsIn(list, lists[list.key]!.grid) : 0), 0);
  const waitingFixes = Object.keys(fixes).length;

  return (
    <div className="space-y-4">
      {saved ? (
        <SavedPanel saved={saved} busy={busy === 'undo'} onUndo={() => void undo(saved.id)} onOpenTab={onOpenTab} />
      ) : (
        state?.last && <LastImport last={state.last} busy={busy !== ''} onUndo={() => void undo(state.last!.id)} />
      )}
      {error && <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/[0.06] px-4 py-3 text-sm text-red-200">{error}</p>}

      <Panel id="import-lists" title="Your lists" hint="Copy a list from Excel and paste it, with its column names. Start with any list; the ones that point at each other are checked together.">
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {LISTS.map((list) => (
            <ListRow key={list.key} list={list} loaded={lists[list.key]} open={open === list.key} disabled={busy !== ''} onOpen={() => setOpen(open === list.key ? null : list.key)} onLoaded={(loaded) => put(list.key, loaded)} />
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-zinc-400">{total ? `${plural(total, 'row', 'rows')} ready to check. Nothing is saved yet.` : 'Checking saves nothing.'}</p>
          {!check && <button type="button" disabled={!total || busy !== ''} onClick={() => void runCheck()} className={`${primaryBtn} max-sm:w-full`}>{busy === 'check' ? 'Checking…' : 'Check the lists'}</button>}
        </div>
      </Panel>

      {check && (
        <div ref={results} tabIndex={-1} className="space-y-4 outline-none" aria-label="What was found" role="region">
          <Found preview={check.preview} fixes={fixes} onFix={(spot, value) => setFixes((current) => { const next = { ...current }; if (value === null) delete next[spot]; else next[spot] = value; return next; })} disabled={busy !== ''} onOpenList={(list) => { setOpen(list); document.getElementById('import-lists')?.scrollIntoView({ behavior: 'smooth' }); }} />
          <SaveBar preview={check.preview} waitingFixes={waitingFixes} busy={busy} onCheck={() => void runCheck()} onSave={() => void save()} />
        </div>
      )}
    </div>
  );
}

const gridsOf = (lists: PastedLists): Lists => Object.fromEntries(Object.entries(lists).map(([name, loaded]) => [name, loaded!.grid]));

/* ---------- pasting ---------- */

function ListRow({ list, loaded, open, disabled, onOpen, onLoaded }: { list: List; loaded?: Loaded; open: boolean; disabled: boolean; onOpen: () => void; onLoaded: (loaded: Loaded | null) => void }) {
  const [problem, setProblem] = useState('');
  const take = (text: string, from: string) => {
    const grid = readGrid(text);
    if (!grid.length) return setProblem('There is nothing in it. Select the rows in Excel, copy them, and paste here.');
    setProblem('');
    onLoaded({ grid, from });
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (/\.(xlsx?|xlsm|numbers|ods)$/i.test(file.name)) return setProblem('This is an Excel file. Open it, select all the rows, copy, and paste them here. Or in Excel choose File › Save As › CSV, and upload that.');
    if (file.size > 2_000_000) return setProblem('This file is too big. Up to 1,000 rows at a time.');
    take(await file.text(), file.name);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([templateCsv(list)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = templateName(list);
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const rows = loaded ? rowsIn(list, loaded.grid) : 0;
  const examples = Math.max(...list.columns.map((column) => column.example.length));

  return (
    <li>
      <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-3 text-left transition hover:bg-white/[0.03] sm:px-4">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">{list.title}</span>
          <span className="mt-0.5 block text-xs text-zinc-400">{list.hint}</span>
        </span>
        {loaded ? <Pill tone="info">{plural(rows, 'row', 'rows')}</Pill> : <span className="text-xs text-zinc-500">Empty</span>}
        <span aria-hidden="true" className={`text-zinc-400 transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-zinc-800 bg-zinc-950/60 px-3.5 py-4 sm:px-4">
          {loaded ? (
            <Pasted list={list} loaded={loaded} disabled={disabled} onClear={() => onLoaded(null)} />
          ) : (
            <>
              <textarea
                aria-label={`Paste ${list.title}`}
                disabled={disabled}
                value=""
                onChange={(event) => take(event.target.value, 'Pasted')}
                rows={1}
                placeholder="Click here and paste the rows from Excel"
                className={`${input} h-24 resize-none border-dashed text-center leading-[4.75rem]`}
              />
              {problem && <p role="alert" className="text-sm text-red-300">{problem}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${ghostBtn} min-h-10 cursor-pointer focus-within:ring-2 focus-within:ring-yellow-400`}>
                  Upload a CSV file
                  <input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls,text/csv" disabled={disabled} className="sr-only" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }} />
                </label>
                <button type="button" onClick={download} className={`${ghostBtn} min-h-10`}>Download the blank file</button>
              </div>
            </>
          )}
          <details className="group" open={!loaded}>
            <summary className="cursor-pointer text-sm font-medium text-zinc-300">The columns, with an example</summary>
            <ul className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {list.columns.map((column) => (
                <li key={column.key} className="text-xs">
                  <p className="font-semibold text-white">{column.name}</p>
                  <p className="text-zinc-400">{column.help}</p>
                </li>
              ))}
            </ul>
            <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead><tr>{list.columns.map((column) => <th key={column.key} scope="col" className="whitespace-nowrap bg-zinc-800/60 px-2.5 py-2 font-semibold text-zinc-300">{column.name}</th>)}</tr></thead>
                <tbody>
                  {Array.from({ length: examples }, (_, row) => (
                    <tr key={row} className="border-t border-zinc-800">{list.columns.map((column) => <td key={column.key} className="whitespace-nowrap px-2.5 py-2 text-zinc-400">{column.example[row] ?? ''}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            {list.key === 'riders' && <p className="mt-2 text-xs text-zinc-400">Leave out CNIC numbers. Riders add their own CNIC in the app, with photos.</p>}
          </details>
        </div>
      )}
    </li>
  );
}

function Pasted({ list, loaded, disabled, onClear }: { list: List; loaded: Loaded; disabled: boolean; onClear: () => void }) {
  const { index, header } = findHeader(list, loaded.grid);
  const columns = list.columns.filter((column) => header.at[column.key] !== undefined);
  const rows = loaded.grid.slice(index + 1).filter((row) => row.some(Boolean));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-zinc-300">{loaded.from === 'Pasted' ? 'Pasted' : loaded.from}: {plural(rows.length, 'row', 'rows')}{columns.length ? `, ${plural(columns.length, 'column', 'columns')} recognised` : ''}</p>
        <button type="button" disabled={disabled} onClick={onClear} className={`${ghostBtn} min-h-10`}>Clear and paste again</button>
      </div>
      {columns.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead><tr>{columns.map((column) => <th key={column.key} scope="col" className="whitespace-nowrap bg-zinc-800/60 px-2.5 py-2 font-semibold text-zinc-300">{column.name}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 3).map((row, at) => <tr key={at} className="border-t border-zinc-800">{columns.map((column) => <td key={column.key} className="max-w-52 truncate px-2.5 py-2 text-zinc-300">{row[header.at[column.key]] ?? ''}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
      {rows.length > 3 && <p className="mt-2 text-xs text-zinc-400">And {plural(rows.length - 3, 'more row', 'more rows')}.</p>}
    </div>
  );
}

/* ---------- what was found ---------- */

function Found({ preview, fixes, onFix, disabled, onOpenList }: { preview: Preview; fixes: Record<string, string>; onFix: (spot: string, value: string | null) => void; disabled: boolean; onOpenList: (list: ListKey) => void }) {
  const say = useToaster();
  const { problems, questions, notes, counts, changes, tomorrow } = preview;
  const lists = LISTS.filter((list) => counts[list.key].rows);
  const props = { fixes, onFix, disabled, onOpenList };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(questionsText(questions));
      say('ok', 'Copied. Paste it into WhatsApp.');
    } catch {
      say('error', 'Could not copy. Allow copying in your browser and try again.');
    }
  };

  return (
    <>
      {problems.length > 0 && (
        <Panel id="import-wrong" title={plural(problems.length, 'thing to fix', 'things to fix')} hint="Nothing can be saved until these are right. Correct them here, or fix your sheet and paste it again. Row numbers match your sheet.">
          <More items={problems} step={20} render={(problem) => <Fix key={`${spotOf(problem)}${problem.text}`} item={problem} tone="bad" {...props} />} />
        </Panel>
      )}
      {questions.length > 0 && (
        <Panel
          id="import-questions"
          title={plural(questions.length, 'question for the owner', 'questions for the owner')}
          hint="The app never fills these in by itself. You can save without them: those rows wait, and you add them later."
          action={<button type="button" onClick={() => void copy()} className={`${ghostBtn} min-h-10`}><Icon name="whatsapp" size={15} /> Copy the questions</button>}
        >
          <More items={questions} step={20} render={(question) => <Fix key={`${spotOf(question)}${question.text}`} item={question} tone="warn" {...props} />} />
        </Panel>
      )}

      <Panel id="import-changes" title="What will be saved">
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {lists.map((list) => <ListChanges key={list.key} list={list} counts={counts[list.key]} changes={changes.filter((change) => change.list === list.key)} />)}
        </ul>
        {notes.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-white">Good to know</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-zinc-300 marker:text-zinc-500">{notes.map((note) => <li key={note}>{note}</li>)}</ul>
          </div>
        )}
      </Panel>

      {tomorrow.rows.length > 0 && !problems.length && (
        <Panel id="import-tomorrow" title={`The board for ${shortDate(tomorrow.date)}`} hint={tomorrow.closed ? 'Bookings for tomorrow have already closed today, so these riders start the day after.' : `${plural(tomorrow.riders, 'rider', 'riders')} from these lists.`}>
          <div className="max-h-96 overflow-auto rounded-xl border border-zinc-800">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-zinc-800 text-xs text-zinc-300"><tr><th scope="col" className="px-3 py-2 font-medium">Shift</th><th scope="col" className="px-3 py-2 font-medium">Home route</th><th scope="col" className="px-3 py-2 text-right font-medium">Riders</th><th scope="col" className="px-3 py-2 text-right font-medium">Seats</th></tr></thead>
              <tbody>
                {tomorrow.rows.map((row) => (
                  <tr key={`${row.shift}${row.leg}${row.route}`} className="border-t border-zinc-800 text-zinc-300">
                    <td className="px-3 py-2">{row.shift}</td><td className="px-3 py-2">{row.route}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.riders}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${row.riders > row.seats ? 'font-semibold text-[var(--p-earth)]' : ''}`}>{row.seats || 'No van'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}

/** One thing to correct or answer, with the cell right there. */
function Fix({ item, tone, fixes, onFix, disabled, onOpenList }: { item: Problem | Question; tone: 'bad' | 'warn'; fixes: Record<string, string>; onFix: (spot: string, value: string | null) => void; disabled: boolean; onOpenList: (list: ListKey) => void }) {
  const list = listOf(item.list);
  const spot = spotOf(item);
  const column = list.columns.find((entry) => entry.key === item.column);
  const also = 'also' in item ? item.also : [];
  const canFix = Boolean(column && item.row !== null && (!also.length || ('together' in item && item.together)));
  const value = fixes[spot] ?? item.value;
  const waits = 'waits' in item ? item.waits : 0;
  return (
    <li className="grid gap-3 px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_15rem] sm:items-center sm:px-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
          <Pill tone={tone}>{item.row === null ? list.title : `Row ${item.row}`}</Pill>
          <span>{[item.row === null ? '' : list.title, item.who].filter(Boolean).join(', ')}</span>
        </p>
        <p className="mt-1.5 text-sm text-zinc-100">{item.text}</p>
        {also.length > 0 && <p className="mt-1 text-xs text-zinc-400">The same on {plural(also.length, 'other row', 'other rows')}: {also.slice(0, 8).join(', ')}{also.length > 8 ? ' and more' : ''}.</p>}
        {waits > 0 && <p className="mt-1 text-xs text-zinc-400">{plural(waits, 'other row waits', 'other rows wait')} for this answer.</p>}
      </div>
      {canFix ? (
        <label className="block text-xs text-zinc-400">
          {column!.name}{also.length > 0 && `, on ${also.length + 1} rows`}
          <input
            value={value}
            disabled={disabled}
            maxLength={MAX_CELL}
            onChange={(event) => onFix(spot, key(event.target.value) === key(item.value) && event.target.value.trim() === item.value ? null : event.target.value)}
            className={`${input} mt-1`}
          />
        </label>
      ) : (
        <button type="button" onClick={() => onOpenList(item.list)} className={`${ghostBtn} min-h-10 sm:justify-self-end`}>Open {list.title.toLowerCase()}</button>
      )}
    </li>
  );
}

function More<T>({ items, step, render }: { items: T[]; step: number; render: (item: T) => ReactNode }) {
  const [shown, setShown] = useState(step);
  return (
    <>
      <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">{items.slice(0, shown).map(render)}</ul>
      {items.length > shown && <button type="button" onClick={() => setShown(shown + step * 5)} className={`${ghostBtn} mt-3 min-h-10`}>Show more ({items.length - shown} left)</button>}
    </>
  );
}

const KIND: Record<Change['kind'], { tone: 'good' | 'info' | 'muted'; word: string }> = { new: { tone: 'good', word: 'New' }, change: { tone: 'info', word: 'Changes' }, same: { tone: 'muted', word: 'Same' } };

function ListChanges({ list, counts, changes }: { list: List; counts: Counts[ListKey]; changes: Change[] }) {
  const [open, setOpen] = useState(false);
  const real = changes.filter((change) => change.kind !== 'same');
  const words = [
    counts.new && `${counts.new} new`, counts.change && `${counts.change} ${counts.change === 1 ? 'changes' : 'change'}`, counts.same && `${counts.same} the same`, counts.waiting && `${counts.waiting} waiting for an answer`,
  ].filter(Boolean).join(', ');
  return (
    <li>
      <button type="button" aria-expanded={open} disabled={!real.length} onClick={() => setOpen(!open)} className="flex min-h-13 w-full items-center gap-3 px-3.5 py-2.5 text-left enabled:hover:bg-white/[0.03] sm:px-4">
        <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
          <span className="block text-sm font-semibold text-white sm:w-52 sm:shrink-0">{list.title}</span>
          <span className="block text-sm text-zinc-300">{words || 'Nothing to save yet'}</span>
        </span>
        {real.length > 0 && <span className="text-xs text-zinc-400">{open ? 'Hide' : 'Look'}</span>}
      </button>
      {open && (
        <div className="border-t border-zinc-800 bg-zinc-950/60 px-3.5 py-3 sm:px-4">
          <More items={real} step={20} render={(change) => (
            <li key={`${change.row}${change.title}`} className="flex items-start gap-3 px-3 py-2.5 text-sm">
              <Pill tone={KIND[change.kind].tone}>{KIND[change.kind].word}</Pill>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-white">{change.title}</span>
                {change.detail.length > 0 && <span className="block text-xs leading-relaxed text-zinc-400">{change.detail.join('. ')}</span>}
              </span>
              {change.row !== null && <span className="shrink-0 text-xs text-zinc-500">Row {change.row}</span>}
            </li>
          )} />
        </div>
      )}
    </li>
  );
}

/* ---------- saving ---------- */

function SaveBar({ preview, waitingFixes, busy, onCheck, onSave }: { preview: Preview; waitingFixes: number; busy: string; onCheck: () => void; onSave: () => void }) {
  const waiting = LISTS.reduce((sum, list) => sum + preview.counts[list.key].waiting, 0);
  const text = busy === 'save'
    ? 'Saving. With many new riders this takes a minute or two. Keep this page open.'
    : waitingFixes
      ? `${plural(waitingFixes, 'correction', 'corrections')} to check. Nothing is saved yet.`
      : preview.problems.length
        ? 'Fix the things above, then check again.'
        : preview.ready
          ? `Ready to save ${savedWords(preview.counts)}.${waiting ? ` ${plural(waiting, 'row waits', 'rows wait')} for an answer and ${waiting === 1 ? 'is' : 'are'} left out.` : ''}`
          : preview.questions.length ? 'Everything here is waiting for an answer, so there is nothing to save yet.' : 'Everything on these lists is already saved. There is nothing to do.';
  const again = waitingFixes > 0 || !preview.ready;
  return (
    <div className={`${card} flex flex-wrap items-center justify-between gap-3 max-lg:mb-4 lg:sticky lg:bottom-4 lg:shadow-lg`}>
      <p role="status" className="min-w-0 flex-1 basis-60 text-sm text-zinc-200">{text}</p>
      {again ? (
        <button type="button" disabled={busy !== ''} onClick={onCheck} className={`${primaryBtn} max-sm:w-full`}>{busy === 'check' ? 'Checking…' : 'Check again'}</button>
      ) : (
        <button type="button" disabled={busy !== ''} onClick={onSave} className={`${primaryBtn} max-sm:w-full`}>{busy === 'save' ? 'Saving…' : 'Save everything'}</button>
      )}
    </div>
  );
}

function SavedPanel({ saved, busy, onUndo, onOpenTab }: { saved: Last; busy: boolean; onUndo: () => void; onOpenTab: (tab: string) => void }) {
  const { counts, rides, first, last } = saved.summary;
  return (
    <section aria-labelledby="import-saved" className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 sm:p-5">
      <h2 id="import-saved" className="flex items-center gap-2 text-[17px] font-bold tracking-tight text-white"><span className="text-emerald-300"><Icon name="check" size={18} /></span> Saved</h2>
      <p className="mt-1.5 text-sm text-zinc-200">{savedWords(counts)}.{rides ? ` ${rides.toLocaleString('en-US')} riding days are booked${first && last ? `, from ${shortDate(first)} to ${shortDate(last)}` : ''}.` : ''}</p>
      {Boolean((counts?.riders?.new ?? 0) + (counts?.drivers?.new ?? 0)) && <p className="mt-1.5 text-sm text-zinc-300">No messages were sent. Tell riders to sign in with the email on your list, using Google or “Forgot password?” to choose a password. Drivers choose theirs the same way on the driver sign-in page.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => onOpenTab('board')} className={`${primaryBtn} max-sm:w-full`}>Open the board</button>
        <button type="button" disabled={busy} onClick={onUndo} className={`${ghostBtn} min-h-11 max-sm:w-full`}>{busy ? 'Undoing…' : 'Undo this import'}</button>
      </div>
    </section>
  );
}

function LastImport({ last, busy, onUndo }: { last: Last; busy: boolean; onUndo: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <section aria-label="Last import" className={`${card} flex flex-wrap items-center justify-between gap-3`}>
      <div className="min-w-0 flex-1 basis-60 text-sm">
        <p className="font-semibold text-white">Last import: {shortDate(new Date(new Date(last.at).getTime() + 5 * 3_600_000).toISOString())}, {timeOf(last.at)}</p>
        <p className="mt-0.5 text-zinc-400">{sure ? 'This takes back what it added and changed, including the new accounts. Anything changed by hand since then stays.' : `${savedWords(last.summary.counts)}.`}</p>
      </div>
      {sure ? (
        <div className="flex gap-2"><button type="button" disabled={busy} onClick={onUndo} className={`${ghostBtn} min-h-10`}>{busy ? 'Undoing…' : 'Yes, undo it'}</button><button type="button" disabled={busy} onClick={() => setSure(false)} className={`${ghostBtn} min-h-10`}>Keep it</button></div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setSure(true)} className={`${ghostBtn} min-h-10`}>Undo</button>
      )}
    </section>
  );
}
