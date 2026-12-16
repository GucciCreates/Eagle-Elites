'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Emblem } from '@/components/brand/logo';
import Link from 'next/link';
import Icon, { type IconName } from '@/components/ui/icons';

/*
 * The frame around every admin page: the sidebar on computers, the top bar on
 * phones, the page header, and the row of pages inside a section.
 */

/** A page of a section; `href` makes it a link to a page of its own (Accounting). */
export type NavTab = { key: string; label: string; count?: number; urgent?: boolean; href?: string };
export type NavGroup = { key: string; label: string; icon: IconName; tabs: NavTab[]; attention: number };

const many = (count: number) => (count > 99 ? '99+' : String(count));

/** Opens the search. The dialog itself (and ⌘K) lives in global-search.tsx. */
export function SearchTrigger({ onOpen, compact = false }: { onOpen: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Search students, drivers and vans"
      className={`flex items-center gap-2.5 rounded-lg border border-zinc-700 bg-zinc-950/60 text-zinc-400 transition hover:border-zinc-500 hover:text-white ${compact ? 'h-10 w-10 justify-center' : 'h-10 w-full px-3 text-left text-[13px]'}`}
    >
      <Icon name="search" size={17} className="shrink-0" />
      {!compact && (
        <>
          <span className="min-w-0 flex-1 truncate">Search riders, vans…</span>
          <kbd className="ee-mono shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">⌘K</kbd>
        </>
      )}
    </button>
  );
}

function ThemeSwitch({ theme, onToggle }: { theme: 'dark' | 'light'; onToggle: () => void }) {
  const light = theme === 'light';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={light}
      aria-label="Light mode"
      title={light ? 'Switch to dark' : 'Switch to light'}
      onClick={onToggle}
      className="relative flex h-[22px] w-11 shrink-0 items-center rounded-full border border-zinc-700 bg-zinc-800 px-0.5"
    >
      <span aria-hidden="true" className={`grid h-4 w-4 place-items-center rounded-full bg-zinc-500 transition-transform ${light ? 'translate-x-[22px]' : ''}`} />
      <Icon name={light ? 'moon' : 'sun'} size={13} className={`absolute text-zinc-400 ${light ? 'left-1.5' : 'right-1.5'}`} />
    </button>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
  return (
    <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-yellow-400/15 text-[11px] font-bold text-yellow-200">
      {initials || 'EE'}
    </span>
  );
}

/** Sidebar: five sections, the open one showing its pages. */
export function AdminSidebar({
  groups,
  activeGroup,
  activeTab,
  onOpenTab,
  onSearch,
  name,
  role,
  theme,
  onToggleTheme,
  onLogout,
}: {
  groups: NavGroup[];
  activeGroup: string;
  activeTab: string;
  onOpenTab: (tab: string) => void;
  onSearch: () => void;
  name: string;
  role: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onLogout: () => void;
}) {
  // The section you're in is open. Pressing it again folds its pages away.
  const [folded, setFolded] = useState<string | null>(null);
  return (
    <aside aria-label="Admin sections" className="ee-admin-side sticky top-0 hidden h-screen flex-col border-r border-zinc-800 lg:flex">
      <div className="flex items-center gap-3 px-5 py-5">
        <Emblem width={42} />
        <span className="leading-tight">
          <span className="block text-[15px] font-semibold text-white">Eagles Elite</span>
          <span className="block text-xs text-zinc-400">Operations</span>
        </span>
      </div>
      <div className="border-y border-zinc-800 px-3.5 py-3.5">
        <SearchTrigger onOpen={onSearch} />
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {groups.map((group) => {
          const active = group.key === activeGroup;
          const open = active && folded !== group.key;
          return (
            <li key={group.key}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => {
                  if (active) setFolded(open ? group.key : null);
                  else {
                    setFolded(null);
                    onOpenTab(group.tabs[0].key);
                  }
                }}
                className={`relative flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition ${active ? 'bg-yellow-400/10 text-yellow-300' : 'text-zinc-300 hover:bg-white/[0.04] hover:text-white'}`}
              >
                {active && <span aria-hidden="true" className="absolute inset-y-0 -left-2.5 w-[3px] bg-yellow-400" />}
                <Icon name={group.icon} size={18} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">{group.label}</span>
                {active ? (
                  <span aria-hidden="true" className="text-[10px] font-semibold uppercase tracking-wide">Active</span>
                ) : (
                  group.attention > 0 && (
                    <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                      {many(group.attention)}
                      <span className="sr-only"> waiting</span>
                    </span>
                  )
                )}
              </button>
              {open && (
                <ul className="ml-[21px] mt-1 border-l border-zinc-800 pb-1.5 pl-3">
                  {group.tabs.map((tab) => {
                    const on = tab.key === activeTab;
                    if (tab.href)
                      return (
                        <li key={tab.key}>
                          <Link href={tab.href} className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-zinc-400 transition hover:bg-white/[0.04] hover:text-white">
                            <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                            <Icon name="arrow-right" size={13} />
                          </Link>
                        </li>
                      );
                    return (
                      <li key={tab.key}>
                        <button
                          type="button"
                          aria-current={on ? 'page' : undefined}
                          onClick={() => onOpenTab(tab.key)}
                          className={`flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition ${on ? 'font-medium text-yellow-300' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
                        >
                          <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                          {tab.urgent && Boolean(tab.count) && <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{many(tab.count ?? 0)}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-2.5 border-t border-zinc-800 px-4 py-3">
        <Avatar name={name} />
        <p className="min-w-0 flex-1 leading-tight" title={`${name} · ${role}`}>
          <span className="block truncate text-[13px] font-medium text-zinc-200">{name}</span>
          <span className="block text-[11px] text-zinc-400">{role}</span>
        </p>
        <ThemeSwitch theme={theme} onToggle={onToggleTheme} />
        <button type="button" onClick={onLogout} aria-label="Log out" title="Log out" className="-mr-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white">
          <Icon name="logout" size={16} />
        </button>
      </div>
    </aside>
  );
}

/** Phones: name, search, theme and log out. The sections are in the bottom bar. */
export function AdminTopBar({ onSearch, theme, onToggleTheme, onLogout }: { onSearch: () => void; theme: 'dark' | 'light'; onToggleTheme: () => void; onLogout: () => void }) {
  const icon = 'grid h-10 w-10 place-items-center rounded-lg border border-zinc-700 bg-zinc-950/60 text-zinc-400 hover:text-white';
  return (
    <div className="ee-admin-side sticky top-0 z-40 flex items-center gap-2 border-b border-zinc-800 px-4 py-2.5 lg:hidden">
      <Emblem width={38} />
      <p className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[15px] font-semibold text-white">Eagles Elite</span>
        <span className="block text-[11px] text-zinc-400">Operations</span>
      </p>
      <SearchTrigger onOpen={onSearch} compact />
      <button type="button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={onToggleTheme} className={icon}>
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
      </button>
      <button type="button" aria-label="Log out" onClick={onLogout} className={icon}>
        <Icon name="logout" size={17} />
      </button>
    </div>
  );
}

/** The date and time in Pakistan, e.g. "Tue, 12 Dec · 07:42 AM PKT". */
function PakistanClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  if (!now) return <span className="ee-mono h-4" />;
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', ...options }).format(now);
  return (
    <time dateTime={now.toISOString()} className="ee-mono whitespace-nowrap text-xs text-zinc-400 sm:text-[13px]">
      {part({ weekday: 'short' })}, {part({ day: 'numeric', month: 'short' })} · {part({ hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase()} PKT
    </time>
  );
}

/** Where you are, what it's for, the time, and how many vans are in service. */
export function AdminHeader({ section, title, hint, vans, children }: { section: string; title: string; hint: string; vans: { active: number; total: number }; /** The page's main button. */ children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-b border-zinc-800 px-4 py-4 sm:px-6 lg:min-h-[88px]">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold leading-snug tracking-tight text-white sm:text-xl">
          {section} · {title}
        </h1>
        <p className="mt-0.5 text-[13px] text-zinc-400">{hint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        {children}
        <PakistanClock />
        {vans.total > 0 && (
          <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${vans.active === vans.total ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
            {vans.active}/{vans.total} vans active
          </span>
        )}
      </div>
    </header>
  );
}

/** Keeps the open page in view in a row that scrolls sideways. */
const showTab = (tab: HTMLButtonElement | null) => {
  const row = tab?.parentElement;
  if (tab && row) row.scrollTo({ left: tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2 });
};

/** The pages of the open section, as an underlined row. */
export function SectionTabs({ group, activeTab, onOpenTab, phoneOnly = false, children }: { group: NavGroup; activeTab: string; onOpenTab: (tab: string) => void; phoneOnly?: boolean; children?: ReactNode }) {
  return (
    <div className={`mb-5 flex items-end gap-4 border-b border-zinc-800 ${phoneOnly ? 'lg:hidden' : ''}`}>
      <nav aria-label={`${group.key} sections`} className="ee-no-bar -mx-4 flex min-w-0 flex-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {group.tabs.map((tab) => {
          const on = tab.key === activeTab;
          if (tab.href)
            return (
              <Link key={tab.key} href={tab.href} className="relative flex min-h-11 shrink-0 items-center gap-1.5 px-3.5 text-[13px] font-medium text-zinc-400 transition hover:text-white">
                {tab.label}
                <Icon name="arrow-right" size={13} />
              </Link>
            );
          return (
            <button
              key={tab.key}
              ref={on ? showTab : undefined}
              type="button"
              aria-current={on ? 'page' : undefined}
              onClick={() => onOpenTab(tab.key)}
              className={`relative flex min-h-11 shrink-0 items-center gap-1.5 px-3.5 text-[13px] font-medium transition ${on ? 'text-yellow-300' : 'text-zinc-400 hover:text-white'}`}
            >
              {tab.label}
              {Boolean(tab.count) && (tab.urgent ? <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{many(tab.count ?? 0)}</span> : <span className="opacity-80">({tab.count})</span>)}
              {on && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-yellow-400" />}
            </button>
          );
        })}
      </nav>
      {children}
    </div>
  );
}

/** Phones: the five sections along the bottom. */
export function AdminBottomBar({ groups, activeGroup, onOpenTab }: { groups: (NavGroup & { short: string })[]; activeGroup: string; onOpenTab: (tab: string) => void }) {
  return (
    <nav aria-label="Admin sections" className="ee-admin-side fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800 pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {groups.map((group) => {
          const on = activeGroup === group.key;
          return (
            <li key={group.key}>
              <button
                type="button"
                aria-current={on ? 'page' : undefined}
                onClick={() => onOpenTab(group.tabs[0].key)}
                className={`relative flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${on ? 'text-yellow-300' : 'text-zinc-400 hover:text-white'}`}
              >
                {on && <span aria-hidden="true" className="ee-pop absolute top-0 h-0.5 w-8 rounded-full bg-yellow-400" />}
                <span className="relative">
                  <Icon name={group.icon} size={22} />
                  {group.attention > 0 && <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[9px] font-bold leading-4 text-white">{many(group.attention)}</span>}
                </span>
                {group.short}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
