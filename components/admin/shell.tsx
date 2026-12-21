'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Emblem } from '@/components/brand/logo';
import Hills from '@/components/brand/hills';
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
      className={`flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 text-zinc-400 transition hover:border-zinc-600 hover:text-white ${compact ? 'h-10 w-10 justify-center' : 'h-10 w-full px-3 text-left text-[13.5px]'}`}
    >
      <Icon name="search" size={15} className="shrink-0" />
      {!compact && (
        <>
          <span className="min-w-0 flex-1 truncate">Search riders, vans…</span>
          <kbd className="ee-mono shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[12px] text-zinc-400">⌘K</kbd>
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
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
    >
      <Icon name={light ? 'moon' : 'sun'} size={17} />
    </button>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
  return (
    <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--p-river-soft)] text-[12px] font-bold text-[var(--p-river)]">
      {initials || 'EE'}
    </span>
  );
}

/** Tiny inline chevron for expandable sidebar groups. */
function NavChevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 text-zinc-500 transition-transform ${open ? 'rotate-90' : ''}`}>
      <path d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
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
      <div className="flex items-center gap-2.5 px-4 py-4">
        <Emblem width={40} />
        <span className="leading-tight">
          <span className="block text-[16px] font-extrabold tracking-[-0.02em] text-white">Eagles Elite</span>
          <span className="block text-[12.5px] text-zinc-400">Operations</span>
        </span>
      </div>
      <div className="px-3 pb-3">
        <SearchTrigger onOpen={onSearch} />
      </div>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2">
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
                className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] transition ${active ? 'font-bold text-white' : 'font-semibold text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
              >
                <Icon name={group.icon} size={18} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">{group.label}</span>
                {group.attention > 0 && (
                  <span className="ee-mono min-w-5 rounded-full bg-red-600 px-1.5 py-1 text-center text-[12px] font-bold leading-none text-white tabular-nums">
                    {many(group.attention)}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
                <NavChevron open={open} />
              </button>
              {open && (
                <ul className="ml-[19px] mt-0.5 space-y-0.5 border-l border-zinc-800 pb-1.5 pl-2.5">
                  {group.tabs.map((tab) => {
                    const on = tab.key === activeTab;
                    if (tab.href)
                      return (
                        <li key={tab.key}>
                          <Link href={tab.href} className="flex min-h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-[13.5px] font-medium text-zinc-400 transition hover:bg-white/[0.04] hover:text-white">
                            <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                            <Icon name="arrow-right" size={12} />
                          </Link>
                        </li>
                      );
                    return (
                      <li key={tab.key}>
                        <button
                          type="button"
                          aria-current={on ? 'page' : undefined}
                          onClick={() => onOpenTab(tab.key)}
                          className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-[13.5px] transition ${on ? 'ee-nav-active font-bold' : 'font-medium text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
                        >
                          <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                          {Boolean(tab.count) && (
                            <span className={`ee-mono rounded-full px-1.5 py-0.5 text-[11.5px] font-semibold leading-none tabular-nums ${tab.urgent ? 'bg-red-600 text-[#fff]' : 'bg-zinc-800 text-zinc-400'}`}>
                              {many(tab.count ?? 0)}
                            </span>
                          )}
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
      {/* The seal's hills, when the screen is tall enough to spare the room. */}
      <div className="relative h-20 shrink-0 overflow-hidden [@media(max-height:720px)]:hidden">
        <Hills />
      </div>
      <div className="flex items-center gap-2 border-t border-zinc-800 px-3 py-3">
        <Avatar name={name} />
        <p className="min-w-0 flex-1 leading-tight" title={`${name} · ${role}`}>
          <span className="block truncate text-[14px] font-bold text-white">{name}</span>
          <span className="block truncate text-[12.5px] text-zinc-400">{role}</span>
        </p>
        <ThemeSwitch theme={theme} onToggle={onToggleTheme} />
        <button type="button" onClick={onLogout} aria-label="Log out" title="Log out" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 transition hover:bg-white/[0.06] hover:text-white">
          <Icon name="logout" size={17} />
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
        <span className="block truncate text-[16px] font-extrabold tracking-[-0.02em] text-white">Eagles Elite</span>
        <span className="block text-[12px] text-zinc-400">Operations</span>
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

/** The time in Pakistan, e.g. "02:05 PM PKT", with the full date on hover. */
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
  if (!now) return <span className="ee-mono h-4 w-20" />;
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', ...options }).format(now);
  const full = `${part({ weekday: 'short' })}, ${part({ day: 'numeric', month: 'short' })} · ${part({ hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase()} PKT`;
  return (
    <time dateTime={now.toISOString()} title={full} className="ee-mono whitespace-nowrap text-[13px] text-zinc-400 tabular-nums">
      {part({ hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase()} PKT
    </time>
  );
}

/** Slim 56px top bar: page title, live fleet pulse, clock, and the page's primary button. */
export function AdminHeader({ section, title, hint, vans, children }: { section: string; title: string; hint: string; vans: { active: number; total: number }; /** The page's main button. */ children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-zinc-800 bg-zinc-900 px-4 py-2.5 sm:px-6 lg:min-h-16">
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-xs font-medium text-zinc-400 lg:hidden">{section} ·</span>
        <h1 title={hint} className="truncate text-[19px] font-extrabold leading-snug tracking-[-0.025em] text-white lg:text-[22px]">
          {title}
        </h1>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="hidden items-center gap-3 sm:flex">
          {vans.total > 0 && (
            <>
              <span className="inline-flex min-h-8 items-center gap-2 whitespace-nowrap rounded-full bg-[var(--p-good-soft)] px-3 text-[13px] font-semibold text-[var(--p-good-ink)] tabular-nums">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${vans.active === vans.total ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                {vans.active} of {vans.total} vans active
              </span>
            </>
          )}
          <PakistanClock />
        </div>
        {children}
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
              className={`relative flex min-h-11 shrink-0 items-center gap-1.5 px-3.5 text-[14px] transition ${on ? 'font-bold text-white' : 'font-medium text-zinc-400 hover:text-white'}`}
            >
              {tab.label}
              {Boolean(tab.count) && (tab.urgent ? <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[11.5px] font-bold leading-none text-white">{many(tab.count ?? 0)}</span> : <span className="opacity-80">({tab.count})</span>)}
              {on && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-[3px] rounded-full bg-yellow-400" />}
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
                className={`relative flex min-h-16 w-full flex-col items-center justify-center gap-0.5 text-[12px] transition ${on ? 'font-bold text-white' : 'font-semibold text-zinc-400 hover:text-white'}`}
              >
                <span className={`relative grid h-[30px] w-[54px] place-items-center rounded-full ${on ? 'bg-yellow-400 text-black' : ''}`}>
                  <Icon name={group.icon} size={20} />
                  {group.attention > 0 && <span className="absolute -top-1 right-1 min-w-4 rounded-full bg-red-500 px-1 text-center text-[11.5px] font-bold leading-4 text-white">{many(group.attention)}</span>}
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
