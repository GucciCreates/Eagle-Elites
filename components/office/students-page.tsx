'use client';

import { useMemo, useRef, useState } from 'react';
import NewStudents, { type ApplicationRow } from '@/components/office/new-students';
import Unfinished, { type UnfinishedRow } from '@/components/office/unfinished';
import { sayWhatsAppWith } from '@/components/office/whatsapp-feedback';
import Icon from '@/components/ui/icons';
import { useToaster } from '@/components/ui/toast';

export type Lists = {
  routes: { id: string; name: string; price: number }[];
  groups: { id: string; university: string; department: string; active?: boolean | null }[];
};

type QueueTab = 'all' | 'pending' | 'unfinished';
const QUEUE_TABS: readonly QueueTab[] = ['all', 'pending', 'unfinished'];

/** New students to check and approve, and who didn't finish signing up. */
export default function StudentsPage({ lists, applications, unfinished, canDecide, onDecided, onActivity }: {
  lists: Lists;
  applications: ApplicationRow[];
  unfinished: UnfinishedRow[];
  canDecide: boolean;
  onDecided: (id: string) => void;
  onActivity: (action: string, details: Record<string, unknown>) => void;
}) {
  const say = useToaster();
  const [tab, setTab] = useState<QueueTab>('all');
  const [query, setQuery] = useState('');
  const [routeFilter, setRouteFilter] = useState('');
  const tabRefs = useRef<Partial<Record<QueueTab, HTMLButtonElement | null>>>({});

  const filteredUnfinished = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return unfinished;
    const digits = needle.replace(/\D/g, '');
    return unfinished.filter((person) => {
      const text = `${person.full_name ?? ''} ${person.email ?? ''} ${person.phone ?? ''}`.toLowerCase();
      if (text.includes(needle)) return true;
      return Boolean(digits && (person.phone ?? '').replace(/\D/g, '').includes(digits));
    });
  }, [query, unfinished]);

  const queueTabs: { id: QueueTab; label: string; count: number; badge: string }[] = [
    { id: 'all', label: 'All', count: applications.length + unfinished.length, badge: 'bg-[var(--p-inset)] text-[var(--p-mute)] font-semibold' },
    { id: 'pending', label: 'Pending', count: applications.length, badge: 'bg-[var(--p-sun-soft)] text-[var(--p-sun-ink)] font-bold' },
    { id: 'unfinished', label: 'Unfinished', count: unfinished.length, badge: 'bg-[var(--p-card)] text-[var(--p-mute)] font-semibold' },
  ];

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: QueueTab) => {
    const index = QUEUE_TABS.indexOf(current);
    let next: QueueTab | undefined;
    if (event.key === 'ArrowRight') next = QUEUE_TABS[(index + 1) % QUEUE_TABS.length];
    else if (event.key === 'ArrowLeft') next = QUEUE_TABS[(index - 1 + QUEUE_TABS.length) % QUEUE_TABS.length];
    else if (event.key === 'Home') next = QUEUE_TABS[0];
    else if (event.key === 'End') next = QUEUE_TABS[QUEUE_TABS.length - 1];
    if (!next) return;
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Student queues" className="flex w-full flex-wrap gap-1 rounded-2xl border border-[var(--p-line)] bg-[var(--p-inset)] p-1 sm:w-auto sm:flex-nowrap">
          {queueTabs.map((item) => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                ref={(el) => { tabRefs.current[item.id] = el; }}
                type="button"
                role="tab"
                tabIndex={selected ? 0 : -1}
                aria-selected={selected}
                onClick={() => setTab(item.id)}
                onKeyDown={(event) => onTabKeyDown(event, item.id)}
                className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 min-[360px]:px-3.5 text-sm font-semibold transition-colors sm:min-h-10 sm:flex-auto ${
                  selected
                    ? 'bg-[var(--p-card)] text-[var(--p-ink)] shadow-[var(--e-1)]'
                    : 'text-[var(--p-mute)] hover:text-[var(--p-ink)]'
                }`}
              >
                <span>{item.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${item.badge}`}>{item.count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:w-72 sm:flex-initial">
            <Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--p-mute)]" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tab === 'unfinished' ? 'Search name, phone, email…' : 'Search name, phone, CNIC…'}
              aria-label="Search students"
              className="ee-input outline-none! !min-h-11 !pl-10 !pr-9 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-[var(--p-mute)] hover:text-[var(--p-ink)]"
              >
                <Icon name="close" size={15} />
              </button>
            )}
          </div>
          {tab !== 'unfinished' && lists.routes.length > 1 && (
            <select
              aria-label="Filter by route"
              value={routeFilter}
              onChange={(event) => setRouteFilter(event.target.value)}
              className="ee-input ee-select !min-h-11 sm:w-52"
            >
              <option value="">All routes</option>
              {lists.routes.map((route) => (
                <option key={route.id} value={route.id}>{route.name}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {tab !== 'unfinished' && (
        <NewStudents
          applications={applications}
          onDecided={onDecided}
          routes={lists.routes}
          groups={lists.groups}
          canDecide={canDecide}
          query={query}
          routeFilter={routeFilter}
          onClearFilters={() => { setQuery(''); setRouteFilter(''); }}
          onWhatsApp={sayWhatsAppWith(say)}
          onActivity={onActivity}
        />
      )}
      {tab !== 'pending' && (
        <Unfinished
          people={filteredUnfinished}
          standalone={tab === 'unfinished'}
          filtered={Boolean(query.trim())}
          onClearSearch={() => setQuery('')}
        />
      )}
    </div>
  );
}
