'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Emblem } from '@/components/brand/logo';
import AssignVehicle from '@/components/office/assign-vehicle';
import Dispatcher from '@/components/office/dispatcher';
import HomePage from '@/components/office/home-page';
import type { ApplicationRow } from '@/components/office/new-students';
import '@/components/office/office.css';
import PaymentsPage from '@/components/office/payments-page';
import SettingsPage from '@/components/office/settings-page';
import StudentsPage, { type Lists } from '@/components/office/students-page';
import Tasks, { Panel } from '@/components/office/tasks';
import { DayPage, Empty, TripPage } from '@/components/office/trips-page';
import { UNFINISHED, type UnfinishedRow } from '@/components/office/unfinished';
import BrandLoader from '@/components/ui/brand-loader';
import Icon, { type IconName } from '@/components/ui/icons';
import { hasLeft, isDay, timesFor } from '@/lib/office/trips';
import { useBoard } from '@/lib/office/use-board';
import { usePayments } from '@/lib/office/use-payments';
import { createClient } from '@/lib/supabase/client';
import { everyWhileVisible } from '@/lib/visible-interval';

const PAGES = { departures: 'Dispatcher View', settings: 'Departure Settings', arrivals: 'Arrivals', payments: 'Payments', students: 'New students' };
const ICONS: Record<keyof typeof PAGES, IconName> = { departures: 'bus', settings: 'calendar', arrivals: 'pin', payments: 'wallet', students: 'users' };
type PageName = keyof typeof PAGES;

/** "#departures/2026-12-30/id": the address holds the page, so the Back button works. */
const readAddress = () => (typeof window === 'undefined' ? '' : window.location.hash.slice(1));
const go = (page: string) => {
  window.location.hash = page;
};

/** The office's dashboard, laid out like the owner's picture: a menu at the side, and blue panels. */
export default function OfficePage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [lists, setLists] = useState<Lists | null>(null);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [unfinished, setUnfinished] = useState<UnfinishedRow[]>([]);
  const [role, setRole] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [address, setAddress] = useState('');
  /** Which sector the departures are shown for; '' is all. */
  const [sector, setSector] = useState('');
  // Accounts staff can't see CNICs or change vans; the database refuses them too.
  const operations = lists !== null && role !== 'accounts';
  const tools = useBoard(supabase, operations);
  // Operations staff don't see money.
  const finance = lists !== null && role !== 'operations';
  const money = usePayments(supabase, finance);

  useEffect(() => {
    const read = () => {
      setAddress(readAddress());
      window.scrollTo(0, 0);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const refresh = useCallback(async () => {
    const [{ data, error }, stopped] = await Promise.all([
      supabase.from('profiles').select('*').eq('status', 'pending').order('applied_at', { ascending: true }),
      supabase.from('profiles').select('id, full_name, email, phone, status, created_at').eq('role', 'student').in('status', UNFINISHED).order('created_at', { ascending: false }),
    ]);
    if (stopped.data) setUnfinished(stopped.data as UnfinishedRow[]);
    if (!error && data) setApplications(data as ApplicationRow[]);
    return !error;
  }, [supabase]);

  const open = useCallback(async () => {
    setFailed(false);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return router.push('/admin/login');
    const [admin, routes, groups, loaded] = await Promise.all([
      supabase.from('admin_users').select('id, staff_role').eq('id', session.user.id).maybeSingle(),
      supabase.from('routes').select('id, name, price').order('name'),
      supabase.from('departure_groups').select('id, university, department, active').order('university'),
      refresh(),
    ]);
    if (admin.error) return setFailed(true);
    if (!admin.data) return router.push('/admin/login');
    if (routes.error || groups.error || !loaded) return setFailed(true);
    setRole(admin.data.staff_role);
    setLists({ routes: routes.data as Lists['routes'], groups: groups.data as Lists['groups'] });
  }, [refresh, router, supabase]);

  /** After the office changed the list of universities. */
  const refreshGroups = useCallback(async () => {
    const { data } = await supabase.from('departure_groups').select('id, university, department, active').order('university');
    if (data) setLists((old) => old && { ...old, groups: data as Lists['groups'] });
  }, [supabase]);

  useEffect(() => {
    const first = window.setTimeout(() => void open(), 0);
    return () => window.clearTimeout(first);
  }, [open]);

  const ready = lists !== null;
  useEffect(() => {
    if (!ready) return;
    const channel = supabase
      .channel('new-students')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => void refresh())
      .subscribe();
    const stop = everyWhileVisible(() => void refresh(), 60_000);
    return () => {
      stop();
      void supabase.removeChannel(channel);
    };
  }, [ready, refresh, supabase]);

  const logActivity = async (action: string, details: Record<string, unknown>) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await supabase.from('admin_activity_log').insert({ admin_id: user.id, action, details: { ...details, admin: user.email ?? 'Admin' } });
  };
  const logout = async () => {
    await supabase.auth.signOut();
    router.push('/admin/login');
  };

  if (!lists && !failed) return <BrandLoader label="Opening the office" detail="Just a moment" />;

  const rides = operations && tools.state !== 'missing';
  const may: PageName[] = [...(rides ? (['departures', 'settings', 'arrivals'] as const) : []), ...(finance && money.state !== 'missing' ? (['payments'] as const) : []), 'students'];
  const [name, date, timeId] = address.split('/');
  const page = may.find((item) => item === name);
  const { board, now } = tools;
  const kind = page === 'departures' ? 'departure' : page === 'arrivals' ? 'arrival' : null;
  const shown = isDay(date, now.date) ? date : now.date;
  const day = kind ? board?.days.get(`${kind}|${shown}`) : undefined;
  const time = day?.times.find((item) => item.id === timeId && item.kind === kind);

  // The menu's "Assign Vehicle": the next departure somebody waits for.
  const today = board?.days.get(`departure|${now.date}`);
  const next = today && (timesFor(today).find((item) => !hasLeft(today, item, now) && !today.cancelled.has(item.id) && today.riders.some((rider) => rider.time === item.id)) ?? timesFor(today).find((item) => !hasLeft(today, item, now)));
  const assign = next ? `departures/${now.date}/${next.id}` : `departures/${now.date}`;

  // One university can be on the list more than once, by department.
  const universities = [...new Set((lists?.groups ?? []).map((group) => group.university))].filter(Boolean).sort().map((item) => ({ name: item, off: !lists!.groups.some((group) => group.university === item && group.active !== false) }));

  const offered = universities.filter((item) => !item.off).map((item) => item.name);

  const content = () => {
    if (!lists) {
      return (
        <div role="alert" className="of-card of-empty">
          <b>Could not open the office</b>
          <button type="button" onClick={() => void open()} className="ee-btn ee-btn-primary">Try again</button>
        </div>
      );
    }
    if (page === 'students') {
      return <StudentsPage lists={lists} applications={applications} unfinished={unfinished} canDecide={operations} onDecided={(id) => setApplications((list) => list.filter((app) => app.id !== id))} onActivity={(action, details) => void logActivity(action, details)} />;
    }
    if (page === 'payments') {
      return (
        <>
          {money.state === 'failed' && (
            <div role="alert" className="of-note of-top" data-tone="bad">
              <span>{money.data ? 'This list may be old: the internet or the server didn’t answer.' : 'Could not load the payments.'}</span>
              <button type="button" className="ee-btn ee-btn-secondary" onClick={() => void money.reload()}>Try again</button>
            </div>
          )}
          {money.data ? <PaymentsPage tools={money} supabase={supabase} open={date} go={go} /> : money.state === 'ok' && <p role="status" className="of-mute">Loading the payments…</p>}
        </>
      );
    }
    if (operations && !board && tools.state === 'ok') return <p role="status" className="of-mute">Loading today’s list…</p>;
    return (
      <>
        {tools.state === 'missing' && <p className="of-note" data-tone="do">Departures and vans show up here after the next database update.</p>}
        {tools.state === 'failed' && (
          <div role="alert" className="of-note of-top" data-tone="bad">
            <span>{board ? 'This list may be old: the internet or the server didn’t answer.' : 'Could not load the departures.'}</span>
            <button type="button" className="ee-btn ee-btn-secondary" onClick={() => void tools.reload()}>Try again</button>
          </div>
        )}
        {!page ? (
          <>
            <HomePage board={board} money={may.includes('payments') ? money.data : undefined} now={now} waiting={applications.length} unfinished={unfinished.length} go={go} />
            {rides && board && today && (
              <>
                <Tasks tools={tools} supabase={supabase} universities={offered} sector={sector} onSector={setSector} go={go} />
                <div className="of-halves of-home">
                  <Panel icon="bus" title="Dispatcher View"><Dispatcher date={now.date} picked={next?.id} tools={tools} sector={sector} onSector={setSector} go={go} /></Panel>
                  <Panel icon="van" title="Assign Vehicle">{next ? <AssignVehicle key={next.id} day={today} time={next} tools={tools} supabase={supabase} /> : <p className="of-mute">No departure left today.</p>}</Panel>
                </div>
              </>
            )}
          </>
        )
          : !board ? null
          : page === 'settings' ? <SettingsPage tools={tools} supabase={supabase} universities={universities} onUniversities={refreshGroups} open={date} item={timeId} go={go} />
          : day?.kind === 'departure' ? (
            <>
              <div className="of-halves" data-picked={time ? true : undefined}>
                <Panel icon="bus" title="Dispatcher View"><Dispatcher date={day.date} picked={time?.id} tools={tools} sector={sector} onSector={setSector} go={go} /></Panel>
                {time && <Panel icon="van" title="Assign Vehicle"><AssignVehicle key={time.id + day.date} day={day} time={time} tools={tools} supabase={supabase} /></Panel>}
              </div>
              {time && <TripPage key={time.id} day={day} time={time} tools={tools} supabase={supabase} go={go} />}
            </>
          )
          : day && time ? <TripPage key={time.id} day={day} time={time} tools={tools} supabase={supabase} go={go} />
          : day ? <DayPage kind={day.kind} date={day.date} tools={tools} go={go} />
          : <Empty title="No list for this day" />}
      </>
    );
  };

  const link = (to: string, text: string, icon: IconName, on: boolean, badge = 0) => (
    <button key={text} type="button" aria-current={on ? 'page' : undefined} onClick={() => go(to)}><Icon name={icon} size={22} /><span>{text}</span>{badge > 0 && <b>{badge}</b>}</button>
  );
  return (
    <div className="admin-shell of" data-admin-theme="light">
      <header className="of-head">
        {page && <button type="button" className="of-back" aria-label="Back" onClick={() => go(time ? `${page}/${shown}` : page === 'settings' && timeId ? `settings/${date}` : '')}><Icon name="arrow-left" size={20} /></button>}
        <span className="of-emblem"><Emblem width={36} /></span>
        {page ? <p>EETS Admin Dashboard</p> : <h1>EETS Admin Dashboard</h1>}
        <button type="button" className="of-out" onClick={() => void logout()}><Icon name="logout" size={17} /> Log out</button>
      </header>
      <div className="of-body">
        <nav className="of-menu" aria-label="Pages">
          {link('', rides ? 'Admin Settings' : 'Home', rides ? 'settings' : 'home', !page)}
          {may.map((item) => (
            <Fragment key={item}>
              {link(item, PAGES[item], ICONS[item], item === page && !(item === 'departures' && time), item === 'students' ? applications.length : item === 'payments' ? money.data?.waiting.length : 0)}
              {item === 'departures' && link(assign, 'Assign Vehicle', 'van', page === item && Boolean(time))}
            </Fragment>
          ))}
        </nav>
        <main className="of-main">
          {page && page !== 'departures' && <h1>{PAGES[page]}</h1>}
          {content()}
        </main>
      </div>
    </div>
  );
}
