'use client';

import '@/components/onboarding/photos.css';
import './student.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Emblem } from '@/components/brand/logo';
import { Glyph, Toast } from '@/components/onboarding/photo-ui';
import type { JoinProfile } from '@/components/onboarding/photos-step';
import UserMenu from '@/components/onboarding/user-menu';
import AlertsCard from '@/components/student/alerts';
import AskOffice from '@/components/student/ask-office';
import DeparturePage from '@/components/student/departure-page';
import FeesPage, { FeePill } from '@/components/student/fees-page';
import FirstWeek from '@/components/student/first-week';
import RidesPage from '@/components/student/rides-page';
import Icon, { type IconName } from '@/components/ui/icons';
import { useToast } from '@/components/ui/toast';
import { BRAND } from '@/lib/brand';
import { useJoining } from '@/lib/onboarding/use-joining';
import { dayWord, timesOf } from '@/lib/rides';
import { formatClock } from '@/lib/settings/operations';
import { feeView } from '@/lib/student/fee-view';
import { keepRides, readRides, type SavedRides } from '@/lib/student/saved-rides';
import { useFees } from '@/lib/student/use-fees';
import { useOnline } from '@/lib/student/use-online';
import { useRides } from '@/lib/student/use-rides';
import { everyWhileVisible } from '@/lib/visible-interval';

/** The approved student's own pages: Rides, Departure and Fees. */
export default function StudentApp() {
  const { supabase, profile, routeName, failed, reload } = useJoining('/dashboard');
  const [saved, setSaved] = useState<SavedRides | null>(null);
  const [stopName, setStopName] = useState<string | null>(null);
  useEffect(() => void readRides().then(setSaved, () => {}), []);
  // In the phone app the last saved rides show at once, before the login is checked.
  const student = profile ?? saved?.student;
  const shownStop = stopName ?? saved?.home?.name ?? null;
  return (
    <div className="ee-paper st-app sd" data-student-theme="light">
      <header className="sd-head ee-frost">
        <div className="sd-top">
          <Emblem width={34} />
          <b>{BRAND.name}</b>
          <div className="min-h-11">{student && <UserMenu name={student.full_name} route={routeName} stop={shownStop} />}</div>
        </div>
      </header>
      {student
        ? <Pages key={student.id} supabase={supabase} student={student} ready={profile !== null} saved={saved?.student.id === student.id ? saved : null} notReady={failed} getReady={reload} onStop={setStopName} />
        : <Waiting failed={failed} onRetry={() => void reload()} />}
    </div>
  );
}

function Pages({ supabase, student, ready, saved, notReady, getReady, onStop }: {
  supabase: SupabaseClient;
  student: JoinProfile;
  /** The login is checked. Until then only what the phone saved can be shown. */
  ready: boolean;
  saved: SavedRides | null;
  /** The login could not be checked. */
  notReady: boolean;
  getReady: () => Promise<void>;
  onStop: (name: string | null) => void;
}) {
  const rides = useRides(supabase, student.id, student.pickup_point_id ?? null, student.institution ?? null, ready);
  const fees = useFees(supabase, student.id, student.route_id ?? null, ready);
  const { toast, say, close } = useToast();
  const { page, from } = usePage();
  const online = useOnline();
  const { now, at } = rides;
  const data = rides.data ?? saved?.data ?? null;
  const home = rides.data ? rides.home : (saved?.home ?? null);
  const failed = !online || (ready ? rides.failed : notReady);

  useEffect(() => {
    onStop(home?.name ?? null);
  }, [home?.name, onStop]);

  useEffect(() => {
    if (rides.data?.week.size && at) void keepRides({ at, home: rides.home, data: rides.data, student: { id: student.id, full_name: student.full_name, fee_start_date: student.fee_start_date, route_id: student.route_id, pickup_point_id: student.pickup_point_id } });
  }, [at, rides.data, rides.home, student]);

  const { reload: reloadRides } = rides;
  const { reload: reloadFees } = fees;
  const reload = useCallback(async () => { await (ready ? Promise.all([reloadRides(), reloadFees()]) : getReady()); }, [getReady, ready, reloadFees, reloadRides]);
  useRetry(ready ? rides.failed || fees.failed : notReady, reload);

  // Most of the time the connection takes a moment, and that needs no words.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 2_500);
    return () => window.clearTimeout(timer);
  }, []);
  const shown = rides.data ? at : saved?.at;
  const note = shown && (failed || (slow && !rides.data)) && (
    <p className="sd-info" role="status">
      <b className="block">{failed ? 'No connection' : 'Connecting…'}</b>
      Your rides as of {formatClock(shown.time)} {dayWord(shown.date, now.date)}.{failed && ' You can change them when you have internet again.'}
    </p>
  );
  const locked = !online || (!rides.data && failed) ? 'No connection. You can change rides when you have internet again.' : rides.data ? null : 'Still connecting. Try again in a moment.';

  const hasTimes = data !== null && data.settings.days.length > 0 && timesOf(data, 'arrival').length > 0 && timesOf(data, 'departure').length > 0;
  const first = hasTimes && data.week.size === 0;
  const view = fees.data && feeView(fees.data.student, fees.data.receipts, now.date, fees.data.graceDays);

  let content: ReactNode;
  if (first) {
    content = <FirstWeek data={data} home={home} now={now} onSave={async (week, text) => { const problem = await rides.saveWeek(week); say(problem ? 'error' : 'ok', problem ?? text); window.scrollTo({ top: 0, behavior: 'instant' }); }} />;
  } else if (page === 'fees') {
    content = fees.data && view ? <FeesPage data={fees.data} view={view} today={now.date} send={fees.send} say={say} /> : <Waiting page="fees" failed={ready ? fees.failed : notReady} onRetry={() => void reload()} />;
  } else if (!data) {
    content = <Waiting page={page} failed={rides.failed} onRetry={() => void reload()} />;
  } else {
    const fee = view && (
      <a href="#fees" className="sd-card sd-spread">
        <b>{view.status === 'paid' || !view.from ? 'Monthly fee' : `${new Date(`${view.from}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })} fee`}</b>
        <span className="sd-end"><FeePill status={view.status} /><Glyph name="chevron" size={16} /></span>
      </a>
    );
    const start = student.fee_start_date ?? null;
    if (!hasTimes && data.week.size === 0) {
      content = (
        <main className="sd-body">
          <h1 className="sr-only">{TABS[page]}</h1>
          <section className="sd-card"><h2>You’re approved</h2><p className="sd-sub mt-1.5">The office is adding the ride times. You’ll choose yours here.</p><div className="mt-3.5"><AskOffice name={student.full_name} /></div></section>
          {fee}
        </main>
      );
    } else if (page === 'departure') {
      content = <DeparturePage data={data} home={home} now={now} startsOn={start} locked={locked} note={note} save={rides.save} say={say} />;
    } else {
      content = <RidesPage data={data} home={home} now={now} startsOn={start} name={student.full_name} locked={locked} note={note} alerts={<AlertsCard />} save={rides.save} say={say}>{fee}</RidesPage>;
    }
  }

  const feeAttention = Boolean(view && (view.status === 'unpaid' || view.refused));
  const swipe = useTabSwipe(page, !first);

  return (
    <>
      {!first && (
        <nav className="sd-tabs ee-frost" aria-label="Pages">
          <div data-page={page}>
            {PAGES.map((name) => (
              <a
                key={name}
                href={`#${name}`}
                aria-current={page === name ? 'page' : undefined}
                onClick={() => page === name && window.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                <span className="sd-tab-icon" aria-hidden="true">
                  <Icon name={TAB_ICONS[name]} size={20} />
                  {name === 'fees' && feeAttention && <span className="sd-tab-dot" />}
                </span>
                {TABS[name]}
              </a>
            ))}
          </div>
        </nav>
      )}
      <div key={page} className="sd-move" data-from={from} {...swipe}>{content}</div>
      <Toast toast={toast} onClose={close} />
    </>
  );
}

/** Swipe left or right on touch screens to move between Rides, Departure and Fees. */
function useTabSwipe(page: PageName, enabled: boolean) {
  const start = useRef<{ x: number; y: number } | null>(null);
  if (!enabled) return {};
  return {
    onTouchStart: (event: React.TouchEvent<HTMLDivElement>) => {
      // Two fingers zoom, and a swipe from the edge is the phone's own "back".
      start.current = null;
      if (event.touches.length !== 1) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], input, select, textarea, .sd-daystrip')) return;
      const touch = event.touches[0];
      if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
      start.current = { x: touch.clientX, y: touch.clientY };
    },
    onTouchEnd: (event: React.TouchEvent<HTMLDivElement>) => {
      if (!start.current || event.changedTouches.length !== 1) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.current.x;
      const dy = touch.clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      const next = PAGES[PAGES.indexOf(page) + (dx < 0 ? 1 : -1)];
      if (next) window.location.hash = `#${next}`;
    },
  };
}

/** While something can't load: tries again every 20 seconds, and at once when the phone is back online. */
function useRetry(failed: boolean, reload: () => Promise<void>) {
  const trying = useRef(false);
  useEffect(() => {
    const again = async () => {
      if (trying.current) return;
      trying.current = true;
      await reload().finally(() => { trying.current = false; });
    };
    const now = () => void again();
    const stop = failed ? everyWhileVisible(now, 20_000) : undefined;
    window.addEventListener('online', now);
    return () => {
      stop?.();
      window.removeEventListener('online', now);
    };
  }, [failed, reload]);
}

const TABS = { rides: 'Rides', departure: 'Departure', fees: 'Fees' };
type PageName = keyof typeof TABS;
const TAB_ICONS: Record<PageName, IconName> = { rides: 'van', departure: 'home', fees: 'wallet' };
/** In the order of the tabs. */
const PAGES = Object.keys(TABS) as PageName[];
const readPage = (): PageName => PAGES.find((name) => typeof window !== 'undefined' && window.location.hash === `#${name}`) ?? 'rides';

/**
 * Rides, or the page named in the address (#departure, #fees), so the phone's back button works.
 * Each page is found where it was left, and comes in from its own side.
 */
function usePage() {
  const [{ page, from }, setPage] = useState<{ page: PageName; from?: 'left' | 'right' }>(() => ({ page: readPage() }));
  const left = useRef({ rides: 0, departure: 0, fees: 0 });
  const shown = useRef(page);
  useEffect(() => {
    // The browser would move the page itself on the way back, a moment too late.
    const before = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const read = () => {
      const next = readPage();
      if (next === shown.current) return;
      left.current[shown.current] = window.scrollY;
      setPage({ page: next, from: PAGES.indexOf(next) > PAGES.indexOf(shown.current) ? 'right' : 'left' });
      shown.current = next;
    };
    window.addEventListener('hashchange', read);
    return () => {
      window.removeEventListener('hashchange', read);
      window.history.scrollRestoration = before;
    };
  }, []);
  // Before the new page is drawn, so it never slides past on the way there.
  useLayoutEffect(() => {
    if (from) window.scrollTo({ top: left.current[page], behavior: 'instant' });
  }, [from, page]);
  return { page, from };
}

function Waiting({ page = 'rides', failed, onRetry }: { page?: PageName; failed: boolean; onRetry: () => void }) {
  return (
    <main className="sd-body" aria-busy={!failed}>
      {failed ? (
        <section className="sd-card text-center">
          <h2>Could not open this page</h2>
          <p className="sd-sub mt-1.5">Check your connection and try again.</p>
          <button type="button" className="ee-btn ee-btn-secondary mt-4" onClick={onRetry}>Try again</button>
        </section>
      ) : (
        <>
          <p className="sr-only" role="status">Loading</p>
          <Outline page={page} />
        </>
      )}
    </main>
  );
}

const Line = ({ className }: { className: string }) => <span className={`ee-sk-line ${className}`} />;

/** The page that is coming, without its words, so nothing jumps when they arrive. */
function Outline({ page }: { page: PageName }) {
  const rows = (count: number, height = 'min-h-16') => Array.from({ length: count }, (_, row) => (
    <div key={row} className={`flex ${height} items-center gap-6 border-t border-[var(--sk-line)] first:border-t-0`}>
      <Line className="w-9" /><Line className={row % 2 ? 'w-1/4' : 'w-1/3'} /><Line className="ml-auto w-12" />
    </div>
  ));
  return (
    <div aria-hidden="true" className="sd-outline ee-sk-late">
      {page === 'rides' ? (
        <>
          <div className="rc ee-sk-card">
            <Line className="my-1.5 w-3/5" />
            <ol>{['w-32', 'w-16', 'w-28'].map((width) => <li key={width}><div className="rc-row justify-between"><Line className={width} /><Line className="!h-6 w-20" /></div></li>)}</ol>
          </div>
          <div className="grid grid-cols-2 gap-2.5"><div className="ee-sk-card h-12" /><div className="ee-sk-card h-12" /></div>
          <div>{rows(3, 'min-h-[46px]')}</div>
        </>
      ) : page === 'departure' ? (
        <div className="ee-sk-card p-4"><Line className="mb-3 w-1/2" /><Line className="mb-4 !h-7 w-4/5" /><div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((box) => <Line key={box} className="!h-12 w-full" />)}</div></div>
      ) : (
        <div className="ee-sk-card px-4 pt-5"><Line className="mb-3 !h-7 w-2/5" /><div>{rows(3)}</div></div>
      )}
      <div className="ee-sk-card px-4 pt-5"><Line className="mb-3 mt-1 w-24" /><div>{rows(page === 'fees' ? 2 : 5)}</div></div>
    </div>
  );
}
