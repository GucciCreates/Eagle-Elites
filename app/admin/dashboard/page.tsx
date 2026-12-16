'use client';

import BrandLoader from '@/components/ui/brand-loader';
import ConnectionBanner, { useOnline } from '@/components/ui/connection-banner';
import Icon, { type IconName } from '@/components/ui/icons';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getPakistanDate, getPakistanWeekStart } from '@/lib/date/pakistan';
import dynamic from 'next/dynamic';
import SectionLoading from '@/components/section-loading';
import { notifyWhatsApp } from '@/lib/whatsapp/client';
import { useToaster } from '@/components/ui/toast';
import { formatPkr } from '@/lib/money';
import { uniqueOptions } from '@/lib/admin/unique-options';
import { sayWhatsAppWith } from '@/components/admin/whatsapp-feedback';
import { monthLabel, shortDate, ViewOnlyNote } from '@/components/admin/kit';
import { DriverList } from '@/components/admin/driver-list';
import { monthlyFee } from '@/lib/onboarding/pricing';
import { AdminBottomBar, AdminHeader, AdminSidebar, AdminTopBar, SectionTabs, type NavTab } from '@/components/admin/shell';
import {
  SLOT_HISTORY_DAYS,
  fetchAdminStudents,
  fetchAnnouncements,
  fetchDepartureSlots,
  fetchFeePayments,
  fetchHelpMessages,
  shiftIsoDate,
} from '@/lib/admin/queries';
import type {
  StaffRole,
  Student,
  Route,
  Coaster,
  Driver,
  HelpMessage,
  ActivityEntry,
  Holiday,
  Notification,
  DepartureSelection,
  AttendanceRecord,
  Application,
  DepartureGroup,
  DepartureSlot,
  DailyAssignment,
  WeeklyPlanRow,
  FeePayment,
} from '@/components/admin/dashboard-types';

// Tabs that live in their own files download only when an admin opens them.
const PaymentSettingsTab = dynamic(() => import('@/components/admin/payment-settings-tab'), { loading: () => <SectionLoading /> });
const TimeOptionsTab = dynamic(() => import('@/components/admin/time-options-tab'), { loading: () => <SectionLoading /> });
const WhatsAppTab = dynamic(() => import('@/components/admin/whatsapp-tab'), { loading: () => <SectionLoading /> });
const ApplicationsTab = dynamic(() => import('@/components/admin/applications-tab'), { loading: () => <SectionLoading variant="admin" /> });
const ProofViewer = dynamic(() => import('@/components/admin/proof-viewer'), { loading: () => <SectionLoading variant="bar" /> });
const PlanTab = dynamic(() => import('@/components/admin/plan-tab'), { loading: () => <SectionLoading /> });
const StaffTab = dynamic(() => import('@/components/admin/staff-tab'), { loading: () => <SectionLoading /> });
const SignupsTab = dynamic(() => import('@/components/admin/signups-tab'), { loading: () => <SectionLoading variant="admin" /> });
const AbsenceAlerts = dynamic(() => import('@/components/admin/absence-alerts'), { loading: () => <SectionLoading /> });
const OperationsSettingsCard = dynamic(() => import('@/components/admin/operations-settings'), { loading: () => <SectionLoading /> });
const DailySummaryCard = dynamic(() => import('@/components/admin/operations-settings').then((mod) => mod.DailySummaryCard), { loading: () => <SectionLoading /> });
const GlobalSearch = dynamic(() => import('@/components/admin/global-search'), { ssr: false });
const PunctualityTab = dynamic(() => import('@/components/admin/punctuality-tab'), { loading: () => <SectionLoading variant="admin" /> });
const ReceiptsTab = dynamic(() => import('@/components/admin/money-tabs').then((mod) => mod.ReceiptsTab), { loading: () => <SectionLoading variant="admin" /> });
const ExpensesTab = dynamic(() => import('@/components/admin/money-tabs').then((mod) => mod.ExpensesTab), { loading: () => <SectionLoading variant="admin" /> });
const ProfitTab = dynamic(() => import('@/components/admin/insight-tabs').then((mod) => mod.ProfitTab), { loading: () => <SectionLoading variant="admin" /> });
const DemandTab = dynamic(() => import('@/components/admin/insight-tabs').then((mod) => mod.DemandTab), { loading: () => <SectionLoading variant="admin" /> });
const SafetyTab = dynamic(() => import('@/components/admin/safety-tabs').then((mod) => mod.SafetyTab), { loading: () => <SectionLoading /> });
const ExtraRidesTab = dynamic(() => import('@/components/admin/safety-tabs').then((mod) => mod.ExtraRidesTab), { loading: () => <SectionLoading /> });
const RunsTab = dynamic(() => import('@/components/admin/runs-tab'), { loading: () => <SectionLoading /> });
const StopsTab = dynamic(() => import('@/components/admin/stops-tab').then((mod) => mod.StopsTab), { loading: () => <SectionLoading /> });
const CleanMonthTab = dynamic(() => import('@/components/admin/money-tabs').then((mod) => mod.CleanMonthTab), { loading: () => <SectionLoading /> });
const LeaveTab = dynamic(() => import('@/components/admin/crew-tabs').then((mod) => mod.LeaveTab), { loading: () => <SectionLoading /> });
const DriverPerformanceTab = dynamic(() => import('@/components/admin/crew-tabs').then((mod) => mod.DriverPerformanceTab), { loading: () => <SectionLoading variant="admin" /> });
const PricingTab = dynamic(() => import('@/components/admin/pricing-tab'), { loading: () => <SectionLoading /> });
const VehiclesTab = dynamic(() => import('@/components/admin/vehicles-tab'), { loading: () => <SectionLoading variant="admin" /> });
const HolidaysTab = dynamic(() => import('@/components/admin/holidays-tab'), { loading: () => <SectionLoading /> });
const MessagesTab = dynamic(() => import('@/components/admin/messages-tab'), { loading: () => <SectionLoading /> });
const AnnouncementsTab = dynamic(() => import('@/components/admin/announcements-tab'), { loading: () => <SectionLoading /> });
const OverviewTab = dynamic(() => import('@/components/admin/overview-tab'), { loading: () => <SectionLoading variant="admin" /> });
const AssignmentsTab = dynamic(() => import('@/components/admin/assignments-tab'), { loading: () => <SectionLoading variant="admin" /> });
const DeparturesTab = dynamic(() => import('@/components/admin/departures-tab'), { loading: () => <SectionLoading variant="admin" /> });
const StudentsTab = dynamic(() => import('@/components/admin/students-tab'), { loading: () => <SectionLoading variant="admin" /> });
const InsightsTab = dynamic(() => import('@/components/admin/insights-tab'), { loading: () => <SectionLoading variant="admin" /> });

/** Rows the database returns per request at most; a full page may be cut short. */
const WEEK_PAGE = 1000;

/** Operations pages accounts staff can look at but not change. */
const VIEW_ONLY_TABS = ['assignments', 'departures', 'vehicles', 'drivers', 'holidays', 'announcements', 'times'];

/** Tabs each staff role does not see. The database enforces the same split. */
const HIDDEN_TABS: Record<StaffRole, string[]> = {
  owner: [],
  operations: ['fees', 'pricing', 'receipts', 'clean-month', 'profit'],
  accounts: ['staff'],
};

/** The five admin sections: a sidebar on computers, a bottom bar on phones (with `short` labels). */
const ADMIN_NAV_GROUPS = [
  { key: 'today', label: 'Today', short: 'Today', icon: 'calendar', tabs: ['overview', 'plan', 'assignments', 'departures', 'attendance', 'extra-rides', 'schedule'] },
  { key: 'riders', label: 'Riders', short: 'Riders', icon: 'users', tabs: ['students', 'applications', 'signups', 'messages', 'punctuality', 'safety'] },
  { key: 'fleet', label: 'Drivers & vans', short: 'Vans', icon: 'wheel', tabs: ['vehicles', 'drivers', 'leave', 'performance'] },
  { key: 'money', label: 'Money', short: 'Money', icon: 'wallet', tabs: ['receipts', 'fees', 'expenses', 'profit', 'clean-month', 'pricing'] },
  // Insights, Demand and Activity are rarely needed, so they come last.
  { key: 'setup', label: 'Setup', short: 'Setup', icon: 'settings', tabs: ['settings', 'runs', 'times', 'stops', 'holidays', 'announcements', 'whatsapp', 'staff', 'insights', 'demand', 'activity'] },
] as const satisfies readonly { key: string; label: string; short: string; icon: IconName; tabs: readonly string[] }[];

const ADMIN_TAB_GROUP = Object.fromEntries(ADMIN_NAV_GROUPS.flatMap((group) => group.tabs.map((tab) => [tab, group.key]))) as Record<string, string>;

/** Each page: its name in the menus, and the header's title and line under it. */
const ADMIN_PAGES: Record<string, { label: string; title: string; hint: string }> = {
  overview: { label: 'Overview', title: 'Live fleet command center', hint: 'What needs the office, and where every van is right now' },
  plan: { label: 'Plan', title: 'Trip planner', hint: 'Build tomorrow’s trips from weekly schedules, then publish them' },
  assignments: { label: 'Assignments', title: 'Van assignments', hint: 'Who rides in which van, and who drives it' },
  departures: { label: 'Departures', title: 'Departure times', hint: 'The times riders can pick, and who has picked one' },
  attendance: { label: 'Attendance', title: 'Trip attendance', hint: 'Who boarded, as recorded by the drivers' },
  'extra-rides': { label: 'Extra rides', title: 'Extra ride requests', hint: 'Riders asking for a seat on another day' },
  schedule: { label: 'Weekly schedule', title: 'Week at a glance', hint: 'Riders expected on each route, day by day' },
  students: { label: 'Students', title: 'Students directory', hint: '' },
  applications: { label: 'Applications', title: 'New applications', hint: 'Check the details and the payment, then approve' },
  signups: { label: 'Unfinished signups', title: 'Unfinished sign-ups', hint: 'People who started joining but haven’t finished' },
  messages: { label: 'Messages', title: 'Help inbox', hint: 'Questions and problems sent by riders' },
  punctuality: { label: 'Scores', title: 'Scores and appeals', hint: 'No-shows, late cancels and riders asking for a second look' },
  safety: { label: 'Safety', title: 'Safety log', hint: 'SOS calls, accidents, breakdowns and driver checks' },
  vehicles: { label: 'Fleet', title: 'Fleet matrix & assignments', hint: 'Seats, drivers, routes and whether each van is ready' },
  drivers: { label: 'Drivers', title: 'Driver accounts', hint: 'Driver logins, phone numbers and usual vans' },
  leave: { label: 'Leave', title: 'Leave requests', hint: 'Days off drivers have asked for' },
  performance: { label: 'Performance', title: 'Driver ratings', hint: 'On-time trips, rider ratings and fuel, driver by driver' },
  receipts: { label: 'Receipts', title: 'Receipt verification & analytics', hint: 'Check fee receipts, match transactions and see the margins' },
  fees: { label: 'Fees', title: 'Fee ledger', hint: 'Who has paid this month, and who hasn’t' },
  expenses: { label: 'Expenses', title: 'Van costs', hint: 'Fuel, repairs and everything else the vans cost' },
  profit: { label: 'Profit', title: 'Route margins', hint: 'What each route earns after its costs' },
  'clean-month': { label: 'Clean month', title: 'Clean-month discounts', hint: 'Riders with a clean record who paid on time' },
  pricing: { label: 'Pricing', title: 'Route pricing', hint: 'The monthly fee for each route' },
  settings: { label: 'Operations', title: 'Rules & cutoffs', hint: 'Closing times, punctuality rules and WhatsApp automation' },
  runs: { label: 'Runs', title: 'Run timetable', hint: 'Each trip a van makes: its stops, times, campuses and days' },
  times: { label: 'Time slots', title: 'Time slots', hint: 'Morning and return times each department can pick' },
  stops: { label: 'Stops', title: 'Routes & stops', hint: 'Add, change and hide pickup stops and sign-up areas' },
  holidays: { label: 'Holidays', title: 'No-service days', hint: 'Days the vans don’t run' },
  announcements: { label: 'Announcements', title: 'Announcements', hint: 'Notices sent to riders’ dashboards and WhatsApp' },
  whatsapp: { label: 'WhatsApp', title: 'WhatsApp messages', hint: 'Connection, templates and delivery' },
  staff: { label: 'Staff', title: 'Staff & roles', hint: 'What each office account can see and change' },
  insights: { label: 'Insights', title: 'Insights', hint: 'Late fees, usage and trends' },
  demand: { label: 'Demand', title: 'Demand', hint: 'Areas people ask for, and why riders leave' },
  activity: { label: 'Activity log', title: 'Activity log', hint: 'Recent actions by the office' },
};

const ROLE_NAMES: Record<StaffRole, string> = { owner: 'Owner', operations: 'Operations', accounts: 'Accounts' };

/** "owner@…" → "Owner": something to show when the account has no name. */
const nameFromEmail = (email: string | undefined) => {
  const local = (email ?? '').split('@')[0].split(/[._+-]+/).filter(Boolean).slice(0, 2).join(' ');
  return local ? local.replace(/(^|\s)\S/g, (letter) => letter.toUpperCase()) : 'Admin';
};

export default function AdminDashboard() {
  const online = useOnline();
  const [students, setStudents] = useState<Student[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [coasters, setCoasters] = useState<Coaster[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [helpMessages, setHelpMessages] = useState<HelpMessage[]>([]);
  const [activityEntries, setActivityEntries] = useState<ActivityEntry[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationTotal, setNotificationTotal] = useState(0);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [isTabPending, startTabTransition] = useTransition();
  const [adminReady, setAdminReady] = useState(false);
  const [staffRole, setStaffRole] = useState<StaffRole>('owner');
  /** Accounts staff see the operations pages but can't change them (the database refuses too). */
  const canEditOps = staffRole !== 'accounts';
  const [staffName, setStaffName] = useState('Admin');
  const [searching, setSearching] = useState(false);
  const [vanQuery, setVanQuery] = useState('');
  const [addingVan, setAddingVan] = useState(false);
  const [departureStatusError, setDepartureStatusError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const attendanceTabOpen = activeTab === 'attendance';
  const [activeNavGroup, setActiveNavGroup] = useState('today');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    return window.localStorage.getItem('eagle-admin-theme') === 'light' ? 'light' : 'dark';
  });
  const [studentRouteFilter, setStudentRouteFilter] = useState('all');
  const [studentPage, setStudentPage] = useState(0);
  const [savingFeeStudent, setSavingFeeStudent] = useState<string | null>(null);
  const [selectedDepartureIds, setSelectedDepartureIds] = useState<string[]>([]);
  const [departureSelections, setDepartureSelections] = useState<DepartureSelection[]>([]);
  const [attendanceDate, setAttendanceDate] = useState(() => typeof window === 'undefined' ? '' : getPakistanDate());
  const [attendanceMonth, setAttendanceMonth] = useState(() => typeof window === 'undefined' ? '' : getPakistanDate().slice(0, 7));
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [attendanceMonthRows, setAttendanceMonthRows] = useState<AttendanceRecord[]>([]);
  const [attendanceError, setAttendanceError] = useState('');

  const [assignDate, setAssignDate] = useState(() =>
    typeof window === 'undefined' ? '' : getPakistanDate(),
  );
  const [driverForm, setDriverForm] = useState({ fullName: '', email: '', phone: '', cnic: '', usualVehicleId: '' });
  const [creatingDriver, setCreatingDriver] = useState(false);
  const [weeklyAssignments, setWeeklyAssignments] = useState<DailyAssignment[]>([]);
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlanRow[]>([]);
  const [todayAssignments, setTodayAssignments] = useState<DailyAssignment[]>([]);
  const [feePayments, setFeePayments] = useState<FeePayment[]>([]);
  const [feeSearch, setFeeSearch] = useState('');

  const say = useToaster();
  const sayWhatsApp = sayWhatsAppWith(say);

  const [feeReportMonth, setFeeReportMonth] = useState(() => typeof window === 'undefined' ? '' : getPakistanDate().slice(0, 7));
  const [departureGroups, setDepartureGroups] = useState<DepartureGroup[]>([]);
  const [departureSlots, setDepartureSlots] = useState<DepartureSlot[]>([]);
  // Earliest slot date loaded so far; older dates are fetched when an admin picks them.
  const [slotsLoadedFrom, setSlotsLoadedFrom] = useState('');
  const [slotDate, setSlotDate] = useState(() =>
    typeof window === 'undefined' ? '' : getPakistanDate(),
  );

  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const changeTab = (tab: string) => {
    setActiveNavGroup(ADMIN_TAB_GROUP[tab] ?? 'today');
    startTabTransition(() => setActiveTab(tab));
  };

  // A link can open a section directly, e.g. Accounting's "See who" opens Fees.
  useEffect(() => {
    if (!adminReady) return;
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (!tab || !(tab in ADMIN_TAB_GROUP) || HIDDEN_TABS[staffRole].includes(tab)) return;
    const timer = window.setTimeout(() => {
      setActiveNavGroup(ADMIN_TAB_GROUP[tab]);
      setActiveTab(tab);
      window.history.replaceState(null, '', window.location.pathname);
    });
    return () => window.clearTimeout(timer);
  }, [adminReady, staffRole]);

  const logAdminActivity = async (action: string, details: Record<string, unknown>) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('admin_activity_log')
      .insert({ admin_id: user.id, action, details: { ...details, admin: user.email ?? 'Admin' } }).select('id, action, details, created_at').single();
    if (data) setActivityEntries((current) => [data as ActivityEntry, ...current].slice(0, 100));
  };

  useEffect(() => {
    const init = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.push('/admin/login');
        return;
      }

      // Fetch Today's card code while the checks below run (it loads only once
      // the page shows, otherwise).
      void import('@/components/admin/morning-checklist');
      void import('@/components/admin/today-board');

      // The lists start now, beside the admin check: the database shows
      // non-admins nothing, and they are sent to the login page below anyway.
      const slotWindowStart = shiftIsoDate(getPakistanDate(), -SLOT_HISTORY_DAYS);
      const essentials = Promise.all([
        fetchAdminStudents(supabase),
        supabase.from('routes').select('*'),
        supabase.from('coasters').select('*'),
        supabase.from('drivers').select('id, email, full_name, phone, cnic, usual_vehicle_id, active').order('full_name'),
        fetchHelpMessages(supabase),
        supabase.from('holidays').select('*').order('date'),
        supabase
          .from('profiles')
          .select('*')
          .eq('status', 'pending')
          .order('applied_at', { ascending: true }),
        supabase
          .from('departure_selections')
          .select('student_id, slot_id, selection_date')
          .eq('selection_date', getPakistanDate()),
      ]);

      // One look at admin_users for both "is this an admin?" and the staff role.
      // staff_role arrives with the admin-operations update; until then everyone is an owner.
      let admin = await supabase.from('admin_users').select('id, staff_role').eq('id', session.user.id).maybeSingle();
      if (admin.error) admin = await supabase.from('admin_users').select('id').eq('id', session.user.id).maybeSingle();
      if (!admin.data) {
        router.push('/admin/login');
        return;
      }
      const role = (admin.data as { staff_role?: string }).staff_role;
      if (role === 'operations' || role === 'accounts') setStaffRole(role);
      const fullName = session.user.user_metadata?.full_name;
      setStaffName(typeof fullName === 'string' && fullName.trim() ? fullName.trim() : nameFromEmail(session.user.email));
      setAdminReady(true);

      const [
        { data: studentsData },
        { data: routesData },
        { data: coastersData },
        { data: driversData },
        { data: helpData },
        { data: holidaysData },
        { data: applicationsData },
        { data: departureSelectionsData, error: departureSelectionsError },
      ] = await essentials;

      // Lists that Today doesn't show load after it, without holding the page.
      void Promise.all([
        fetchAnnouncements(supabase),
        supabase
          .from('departure_groups')
          .select('*')
          .eq('active', true)
          .order('university'),
        fetchDepartureSlots(supabase, slotWindowStart),
        supabase.from('admin_activity_log').select('id, action, details, created_at').order('created_at', { ascending: false }).limit(100),
      ]).then(([{ data: notificationsData, count: notificationsCount }, { data: departureGroupsData }, { data: departureSlotsData, error: departureSlotsError }, { data: activityData }]) => {
        if (notificationsData) {
          setNotifications(notificationsData as Notification[]);
          setNotificationTotal(notificationsCount ?? notificationsData.length);
        }
        if (departureGroupsData) setDepartureGroups(departureGroupsData as DepartureGroup[]);
        if (departureSlotsData) {
          setDepartureSlots(departureSlotsData as DepartureSlot[]);
          setSlotsLoadedFrom(slotWindowStart);
        }
        if (departureSlotsError) setDepartureStatusError(departureSlotsError.message || 'Departure selection data is temporarily unavailable.');
        // Entries logged while this loaded stay on top.
        if (activityData) setActivityEntries((current) => [...current, ...(activityData as ActivityEntry[]).filter((entry) => !current.some((row) => row.id === entry.id))].slice(0, 100));
      });

      if (studentsData) setStudents(studentsData as Student[]);
      if (routesData) setRoutes(routesData as Route[]);
      if (coastersData) setCoasters(coastersData as Coaster[]);
      if (driversData) setDrivers(driversData as Driver[]);
      if (helpData) setHelpMessages(helpData as HelpMessage[]);
      if (holidaysData) setHolidays(holidaysData as Holiday[]);
      if (applicationsData) setApplications(applicationsData as Application[]);
      if (departureSelectionsError) setDepartureStatusError(departureSelectionsError.message || 'Departure selection data is temporarily unavailable.');
      if (departureSelectionsData) {
        setSelectedDepartureIds(departureSelectionsData.map((selection) => selection.student_id));
        setDepartureSelections(departureSelectionsData as DepartureSelection[]);
      }
      setLoading(false);
    };

    void init();
  }, [router, supabase]);

  useEffect(() => {
    if (!adminReady) return;
    const refreshApplications = async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('status', 'pending')
        .order('applied_at', { ascending: true });
      if (!error && data) setApplications(data as Application[]);
    };

    const channel = supabase
      .channel('admin-application-alerts')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => void refreshApplications(),
      )
      .subscribe();
    const interval = window.setInterval(() => void refreshApplications(), 60_000);

    return () => {
      window.clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [adminReady, supabase]);

  useEffect(() => {
    if (!adminReady || !attendanceDate || !attendanceMonth) return;
    const wantMonth = attendanceTabOpen;
    let cancelled = false;
    const monthStart = `${attendanceMonth}-01`;
    const [year, month] = attendanceMonth.split('-').map(Number);
    const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    const columns = 'student_id, assignment_date, driver_id, driver_name, attendance_status, attendance_marked_at';
    // The day's rows feed the sidebar badge; the month report only shows on its tab.
    void Promise.all([
      supabase.from('daily_assignments').select(columns).eq('assignment_date', attendanceDate),
      wantMonth
        ? supabase.from('daily_assignments').select(columns).gte('assignment_date', monthStart).lt('assignment_date', nextMonth)
        : Promise.resolve(null),
    ]).then(([daily, monthly]) => {
      if (cancelled) return;
      const error = daily.error ?? monthly?.error;
      setAttendanceError(error?.message ?? '');
      if (daily.data) setAttendanceRows(daily.data as AttendanceRecord[]);
      if (monthly?.data) setAttendanceMonthRows(monthly.data as AttendanceRecord[]);
    });
    return () => { cancelled = true; };
  }, [adminReady, attendanceDate, attendanceMonth, attendanceTabOpen, supabase]);

  useEffect(() => {
    if (!adminReady || !assignDate) return;
    const weekStart = getPakistanWeekStart();
    const weekEndDate = new Date(`${weekStart}T00:00:00Z`);
    weekEndDate.setUTCDate(weekEndDate.getUTCDate() + 6);
    const weekEnd = weekEndDate.toISOString().slice(0, 10);
    const columns = 'id, student_id, assignment_date, route_id, coaster_id, driver_id, seat_confirmed, profiles!inner(full_name, route_id), coasters(coaster_number, seat_capacity)';
    const dayRows = () => supabase.from('daily_assignments').select(columns).eq('assignment_date', assignDate);
    const inWeek = assignDate >= weekStart && assignDate <= weekEnd;
    void Promise.all([
      supabase.from('daily_assignments').select(columns).gte('assignment_date', weekStart).lte('assignment_date', weekEnd),
      // Another week's day always needs its own request.
      inWeek ? Promise.resolve(null) : dayRows(),
      supabase.from('weekly_schedules').select('student_id, week_start, day_of_week, profiles!inner(full_name, route_id, routes(name)), pickup_points(name)').eq('week_start', getPakistanWeekStart(1)),
    ]).then(async ([week, day, plan]) => {
      const weekRows = week.data as unknown as DailyAssignment[] | null;
      if (weekRows) setWeeklyAssignments(weekRows);
      if (plan.data) setWeeklyPlan(plan.data as unknown as WeeklyPlanRow[]);
      // A day inside this week comes out of the week's rows, unless the week
      // hit the database's 1,000-row page and may be cut short.
      if (inWeek && weekRows && weekRows.length < WEEK_PAGE) {
        setTodayAssignments(weekRows.filter((row) => row.assignment_date === assignDate));
        return;
      }
      const rows = day ?? (await dayRows());
      if (rows.data) setTodayAssignments(rows.data as unknown as DailyAssignment[]);
    });
  }, [adminReady, assignDate, supabase]);

  // Fee payments are only shown on the Fees tab: load them when it opens.
  useEffect(() => {
    if (!adminReady || !feeReportMonth || activeTab !== 'fees') return;
    let cancelled = false;
    void fetchFeePayments(supabase, feeReportMonth).then(({ data }) => {
      if (!cancelled && data) setFeePayments(data as FeePayment[]);
    });
    return () => { cancelled = true; };
  }, [activeTab, adminReady, feeReportMonth, supabase]);

  // A slot date older than what's loaded: fetch just that day.
  useEffect(() => {
    if (!adminReady || !slotDate || !slotsLoadedFrom || slotDate >= slotsLoadedFrom) return;
    let cancelled = false;
    void fetchDepartureSlots(supabase, slotDate, slotDate).then(({ data }) => {
      if (cancelled || !data) return;
      setDepartureSlots((current) => [
        ...current.filter((slot) => slot.slot_date !== slotDate),
        ...(data as DepartureSlot[]),
      ]);
    });
    return () => { cancelled = true; };
  }, [adminReady, slotDate, slotsLoadedFrom, supabase]);

  useEffect(() => {
    if (!adminReady) return;
    const refreshSelections = async () => {
      const { data, error } = await supabase
        .from('departure_selections')
        .select('student_id, slot_id, selection_date')
        .eq('selection_date', getPakistanDate());
      if (error || !data) return;
      setDepartureSelections(data as DepartureSelection[]);
      setSelectedDepartureIds(data.map((selection) => selection.student_id));
    };
    const channel = supabase
      .channel('admin-departure-selection-overview')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'departure_selections' }, () => void refreshSelections())
      .subscribe();
    const interval = window.setInterval(() => void refreshSelections(), 60_000);
    return () => {
      window.clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [adminReady, supabase]);

  const universities = uniqueOptions([...departureGroups.map((group) => group.university), ...students.map((student) => student.institution)]);

  const handleMarkStudentPaid = async (studentId: string) => {
    setSavingFeeStudent(studentId);
    const { error } = await supabase.from('profiles').update({ fee_status: 'paid' }).eq('id', studentId);
    if (error) say('error', `Couldn’t record payment: ${error.message}`);
    else {
      const student = students.find((item) => item.id === studentId);
      void logAdminActivity('Marked student as paid', { student_id: studentId, student_name: student?.full_name });
      setStudents((current) => current.map((student) => student.id === studentId ? { ...student, fee_status: 'paid' } : student));
      const { data } = await fetchFeePayments(supabase, feeReportMonth);
      if (data) setFeePayments(data as FeePayment[]);
    }
    setSavingFeeStudent(null);
  };

  const handleCreateDriver = async () => {
    if (creatingDriver) return;
    setCreatingDriver(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Your session expired. Sign in again.');
      const response = await fetch('/api/admin/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(driverForm),
      });
      const result = await response.json() as { driver?: Driver; error?: string };
      if (!response.ok || !result.driver) throw new Error(result.error ?? 'Could not create the driver account.');
      setDrivers((current) => [...current, result.driver!].sort((a, b) => a.full_name.localeCompare(b.full_name)));
      setDriverForm({ fullName: '', email: '', phone: '', cnic: '', usualVehicleId: '' });
      say('ok', 'Driver account created. An invitation email was sent so they can set their password.');
    } catch (error) {
      say('error', error instanceof Error ? error.message : 'Could not create the driver account.');
    } finally {
      setCreatingDriver(false);
    }
  };

  const handleToggleDriver = async (driver: Driver) => {
    const { error } = await supabase.from('drivers').update({ active: !driver.active }).eq('id', driver.id);
    if (error) say('error', `Could not update driver: ${error.message}`);
    else setDrivers((current) => current.map((item) => item.id === driver.id ? { ...item, active: !driver.active } : item));
  };

  const handleFeeReminders = async (studentIds: string[]) => {
    if (!studentIds.length) return;
    const result = await notifyWhatsApp({ event: 'announcement_students', studentIds, title: 'Monthly fee reminder', message: `Our records show your ${feeReportMonth} transport fee is unpaid. Please contact Eagles Elite if you have already paid.` });
    sayWhatsApp(result);
  };

  const downloadMonthlyInvoice = () => {
    const monthStart = `${feeReportMonth}-01`;
    const paidByStudent = new Map(feePayments.filter((payment) => payment.fee_month === monthStart).map((payment) => [payment.student_id, payment]));
    const rows = students.filter((student) => student.status === 'active').map((student) => {
      const paid = paidByStudent.get(student.id);
      const price = routes.find((route) => route.id === student.route_id)?.price;
      const expected = price != null ? monthlyFee(Number(price), Boolean(student.wants_ac)) : 0;
      const due = student.fee_due_date ?? `${feeReportMonth}-01`;
      const overdue = student.fee_status !== 'paid' ? Math.max(0, Math.floor((Date.now() - new Date(`${due}T00:00:00`).getTime()) / 86400000)) : 0;
      return [student.full_name, student.email, student.institution ?? '', student.routes?.name ?? '', expected, paid ? paid.amount : 0, paid ? 'Paid' : 'Unpaid', overdue];
    });
    const csv = [['Student', 'Email', 'University', 'Route', 'Expected PKR', 'Collected PKR', 'Status', 'Days overdue'], ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `eagles-elite-fees-${feeReportMonth}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const unpaidCount = students.filter(
    (student) => student.fee_status !== 'paid',
  ).length;
  const openMessages = helpMessages.filter(
    (message) => message.status === 'open',
  ).length;
  const unreadMessages = helpMessages.filter((message) => !message.admin_read_at).length;
  const today = assignDate || '';
  const activeStudentCount = students.filter((student) => student.status === 'active').length;

  const vanOf = new Map(todayAssignments.flatMap((row): [string, string][] => (row.coasters ? [[row.student_id, row.coasters.coaster_number]] : [])));
  const canOpen = (key: string) => !HIDDEN_TABS[staffRole].includes(key) && (key !== 'staff' || staffRole === 'owner');
  const inService = coasters.filter((van) => van.maintenance_status !== 'retired');
  const vansActive = inService.filter((van) => van.maintenance_status !== 'maintenance').length;
  /** Shown beside a page's name. Red ones are waiting on the office. */
  const tabCount: Record<string, number> = {
    students: students.length,
    applications: applications.length,
    messages: unreadMessages,
    fees: unpaidCount,
    vehicles: inService.length,
    drivers: drivers.filter((driver) => driver.active).length,
  };
  const URGENT = ['applications', 'messages', 'fees'];
  const attention: Record<string, number> = { riders: applications.length + unreadMessages, money: staffRole === 'operations' ? 0 : unpaidCount };
  const navGroups = ADMIN_NAV_GROUPS.map((group) => ({
    key: group.key,
    label: group.label,
    short: group.short,
    icon: group.icon as IconName,
    attention: attention[group.key] ?? 0,
    tabs: [
      ...group.tabs.filter(canOpen).map((key): NavTab => ({ key, label: ADMIN_PAGES[key].label, count: tabCount[key], urgent: URGENT.includes(key) })),
      // The full accounts page: months of fees, expenses and trends.
      ...(group.key === 'money' && staffRole !== 'operations' ? [{ key: 'accounting', label: 'Accounting', href: '/admin/accounting' }] : []),
    ],
  }));
  const navGroup = navGroups.find((group) => group.key === activeNavGroup) ?? navGroups[0];
  const pageInfo = ADMIN_PAGES[activeTab] ?? ADMIN_PAGES.overview;
  const pageHint = activeTab === 'students' ? `${students.length} registered student${students.length === 1 ? '' : 's'} · ${unpaidCount} unpaid` : pageInfo.hint;

  const toggleTheme = () =>
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      window.localStorage.setItem('eagle-admin-theme', next);
      return next;
    });
  const logout = async () => {
    await supabase.auth.signOut();
    try {
      localStorage.removeItem('ee-admin-needs-you');
    } catch {
      // Storage blocked: nothing was saved.
    }
    router.push('/admin/login');
  };

  if (loading) {
    return <BrandLoader label="Loading the command center" detail="Syncing vans, riders and fees" preview="admin" />;
  }

  return (
    <div className="admin-shell min-h-screen text-white lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]" data-admin-theme={theme}>
      <GlobalSearch supabase={supabase} students={students} drivers={drivers} vans={coasters} onOpenTab={changeTab} open={searching} onOpenChange={setSearching} />
      <AdminSidebar
        groups={navGroups}
        activeGroup={activeNavGroup}
        activeTab={activeTab}
        onOpenTab={changeTab}
        onSearch={() => setSearching(true)}
        name={staffName}
        role={ROLE_NAMES[staffRole]}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={() => void logout()}
      />
      <div className="min-w-0">
        <AdminTopBar onSearch={() => setSearching(true)} theme={theme} onToggleTheme={toggleTheme} onLogout={() => void logout()} />
        <AdminHeader section={navGroup.label} title={pageInfo.title} hint={pageHint} vans={{ active: vansActive, total: inService.length }}>
          {activeTab === 'vehicles' && canEditOps && (
            <button type="button" onClick={() => setAddingVan(true)} className="order-last flex min-h-10 sm:order-none items-center gap-1.5 rounded-lg bg-yellow-400 px-4 text-[13px] font-semibold text-black">
              <Icon name="plus" size={16} /> Add vehicle
            </button>
          )}
        </AdminHeader>
        <div className="sticky top-[3.75rem] z-30 mx-auto max-w-[90rem] px-4 sm:px-6 lg:top-0">
          <ConnectionBanner app="admin" online={online} className="mt-3" />
        </div>
        <main className="mx-auto max-w-[90rem] px-4 pb-28 pt-4 sm:px-6 lg:pb-8">
        <SectionTabs group={navGroup} activeTab={activeTab} onOpenTab={changeTab} phoneOnly={navGroup.key === 'today'}>
          {activeTab === 'vehicles' && (
            <label className="relative hidden pb-2 md:block">
              <span className="sr-only">Filter vans</span>
              <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-[18px] -translate-y-1/2 text-zinc-500" />
              <input type="search" value={vanQuery} onChange={(event) => setVanQuery(event.target.value)} placeholder="Filter by status, route…" className="h-9 w-56 rounded-lg border border-zinc-700 bg-zinc-950 pl-9 pr-2 text-[13px] text-white outline-none focus:border-yellow-400" />
            </label>
          )}
        </SectionTabs>

        {isTabPending && <SectionLoading variant="bar" />}

        <div key={activeTab} className="ee-enter">
        {!canEditOps && VIEW_ONLY_TABS.includes(activeTab) && <ViewOnlyNote canEdit={false} />}
        {activeTab === 'times' && <TimeOptionsTab canEdit={canEditOps} groups={departureGroups} />}
        {activeTab === 'whatsapp' && <WhatsAppTab />}
        {activeTab === 'settings' && (
          <div className="space-y-4">
            <OperationsSettingsCard canEdit={staffRole !== 'accounts'} canEditDiscount={staffRole === 'owner'} onOpenTab={changeTab} />
            <div className="grid items-start gap-4 xl:grid-cols-2">
              {staffRole !== 'operations' && <PaymentSettingsTab />}
              {staffRole === 'owner' && <DailySummaryCard />}
            </div>
          </div>
        )}
        {activeTab === 'punctuality' && <PunctualityTab canEdit={staffRole !== 'accounts'} />}
        {activeTab === 'performance' && <DriverPerformanceTab />}
        {activeTab === 'leave' && <LeaveTab canEdit={staffRole !== 'accounts'} />}
        {activeTab === 'receipts' && staffRole !== 'operations' && (
          <ReceiptsTab onPaid={(id) => setStudents((list) => list.map((student) => (student.id === id ? { ...student, fee_status: 'paid' } : student)))} />
        )}
        {activeTab === 'expenses' && <ExpensesTab canEdit />}
        {activeTab === 'clean-month' && staffRole !== 'operations' && <CleanMonthTab />}
        {activeTab === 'profit' && staffRole !== 'operations' && <ProfitTab />}
        {activeTab === 'demand' && <DemandTab />}
        {activeTab === 'safety' && <SafetyTab canEdit={staffRole !== 'accounts'} />}
        {activeTab === 'extra-rides' && <ExtraRidesTab canEdit={staffRole !== 'accounts'} />}
        {activeTab === 'runs' && <RunsTab canEdit={staffRole !== 'accounts'} />}
        {activeTab === 'stops' && <StopsTab canEdit={staffRole !== 'accounts'} />}
        {activeTab === 'plan' && <PlanTab canPublish={staffRole !== 'accounts'} />}
        {activeTab === 'staff' && staffRole === 'owner' && <StaffTab />}
        {activeTab === 'signups' && <SignupsTab />}

        {activeTab === 'overview' && <OverviewTab supabase={supabase} students={students} routes={routes} coasters={coasters} drivers={drivers} holidays={holidays} applications={applications} staffRole={staffRole} todayAssignments={todayAssignments} selectedDepartureIds={selectedDepartureIds} departuresPosted={departureSlots.some((slot) => slot.slot_date === today)} activeStudentCount={activeStudentCount} unreadMessages={unreadMessages} today={today} changeTab={changeTab} setStudentRouteFilter={setStudentRouteFilter} setStudentPage={setStudentPage} />}

        {activeTab === 'schedule' && (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Operations · Monday to Sunday</p><h2 className="mt-1 text-xl font-semibold text-white">Weekly travel schedule</h2><p className="mt-1 text-sm text-zinc-400">Daily headcounts by route, with scheduled vehicles and drivers.</p></div>
              <button type="button" onClick={() => changeTab('assignments')} className="rounded-xl border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:border-yellow-400">Manage assignments →</button>
            </div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">Next week student plan · from {shortDate(getPakistanWeekStart(1))}</h3>
            <div className="mb-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((weekday) => {
                const rows = weeklyPlan.filter((row) => row.day_of_week.toLowerCase() === weekday.toLowerCase());
                const routesForDay = routes.map((route) => ({ route, students: rows.filter((row) => row.profiles?.route_id === route.id) })).filter((group) => group.students.length);
                return (
                  <article key={weekday} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
                    <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold text-white">{weekday}</h4><span className="text-xs text-zinc-500">{rows.length} planned</span></div>
                    {routesForDay.length ? <div className="space-y-2">{routesForDay.map(({ route, students: routeStudents }) => {
                      const vehicle = coasters.find((item) => item.default_route_id === route.id && item.maintenance_status !== 'maintenance' && item.maintenance_status !== 'retired');
                      const capacity = vehicle?.seat_capacity ?? 0;
                      const overCapacity = capacity > 0 && routeStudents.length > capacity;
                      const underused = capacity > 0 && routeStudents.length <= capacity / 2;
                      return <div key={route.id} className="rounded-xl border border-zinc-800 px-3 py-2">
                        <div className="flex justify-between gap-2"><span className="text-sm text-zinc-200">{route.name}</span><span className="text-xs text-zinc-400">{routeStudents.length} rider{routeStudents.length === 1 ? '' : 's'}</span></div>
                        <p className="mt-1 text-xs text-zinc-500">Pickup points: {[...new Set(routeStudents.map((row) => row.pickup_points?.name).filter(Boolean))].join(', ') || 'not set'}</p>
                        {overCapacity ? <p className="mt-1 text-xs font-medium text-red-300">Capacity warning: {routeStudents.length} riders for {capacity} seats</p> : vehicle ? <p className="mt-1 text-xs text-zinc-500">Usual vehicle {vehicle.coaster_number} · {capacity} seats</p> : <p className="mt-1 text-xs text-amber-200">No available usual vehicle</p>}
                        {underused && <p className="mt-1 text-xs text-amber-200">Low utilisation · {capacity - routeStudents.length} seats would be unused</p>}
                        <details className="mt-2"><summary className="cursor-pointer text-xs text-yellow-300">View students</summary><p className="mt-1 text-xs leading-5 text-zinc-400">{routeStudents.map((row) => row.profiles?.full_name ?? 'Student').join(', ')}</p></details>
                      </div>;
                    })}</div> : <p className="rounded-xl border border-dashed border-zinc-800 px-3 py-5 text-center text-xs text-zinc-500">No students scheduled</p>}
                  </article>
                );
              })}
            </div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">Assigned vehicles this week</h3>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 7 }, (_, index) => {
                const start = new Date(`${getPakistanWeekStart()}T00:00:00Z`);
                start.setUTCDate(start.getUTCDate() + index);
                const date = start.toISOString().slice(0, 10);
                const dayRows = weeklyAssignments.filter((row) => row.assignment_date === date);
                const byRoute = routes.map((route) => ({ route, rows: dayRows.filter((row) => row.route_id === route.id || row.profiles?.route_id === route.id) })).filter((group) => group.rows.length);
                const weekday = start.toLocaleDateString('en-PK', { weekday: 'long', timeZone: 'UTC' });
                return <article key={date} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
                  <div className="mb-3 flex items-center justify-between"><div><h3 className="font-semibold text-white">{weekday}</h3><p className="text-xs text-zinc-500">{shortDate(date)}</p></div><span className="rounded-full bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300">{dayRows.length} student{dayRows.length === 1 ? '' : 's'}</span></div>
                  {!byRoute.length ? <p className="rounded-xl border border-dashed border-zinc-800 px-3 py-5 text-center text-xs text-zinc-500">No trips assigned</p> : <div className="space-y-3">{byRoute.map(({ route, rows }) => {
                    const vehicle = coasters.find((item) => item.id === rows[0]?.coaster_id);
                    const full = vehicle?.seat_capacity ? rows.length > vehicle.seat_capacity : false;
                    return <div key={route.id} className="rounded-xl border border-zinc-800 px-3 py-2.5"><div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-zinc-200">{route.name}</p><span className="text-xs text-zinc-400">{rows.length} rider{rows.length === 1 ? '' : 's'}</span></div><p className="mt-1 text-xs text-zinc-500">{vehicle?.coaster_number ?? 'Vehicle pending'} · {rows.filter((row) => row.seat_confirmed).length} confirmed</p>{full && <p className="mt-1 text-xs font-semibold text-red-300">Capacity exceeded · {vehicle?.seat_capacity} seats</p>}</div>;
                  })}</div>}
                </article>;
              })}
            </div>
          </section>
        )}

        {activeTab === 'students' && <StudentsTab students={students} routes={routes} departureGroups={departureGroups} universities={universities} studentRouteFilter={studentRouteFilter} setStudentRouteFilter={setStudentRouteFilter} studentPage={studentPage} setStudentPage={setStudentPage} setStudents={setStudents} setFeePayments={setFeePayments} feeReportMonth={feeReportMonth} logAdminActivity={logAdminActivity} vanOf={vanOf} canSeeMoney={staffRole !== 'operations'} />}

        {activeTab === 'applications' && (
          <ApplicationsTab
            applications={applications}
            onRemove={(ids) =>
              setApplications((prev) => prev.filter((a) => !ids.includes(a.id)))
            }
            routes={routes}
            groups={departureGroups}
            allTransactions={students as unknown as { id: string; payment_transaction_id: string | null }[]}
            onWhatsApp={(result) => sayWhatsApp(result)}
            onActivity={(action, details) => void logAdminActivity(action, details)}
          />
        )}

        {activeTab === 'drivers' && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr_1.1fr]">
            {canEditOps && <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
              <h2 className="text-xl font-semibold text-white">Create driver login</h2>
              <p className="mt-1 text-sm text-zinc-400">Drivers receive an email invitation to set a password and sign in to record attendance for assigned trips.</p>
              <div className="mt-4 space-y-3">
                <input aria-label="Driver full name" value={driverForm.fullName} onChange={(event) => setDriverForm((value) => ({ ...value, fullName: event.target.value }))} placeholder="Driver full name" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white" />
                <input aria-label="Driver email" type="email" autoComplete="email" value={driverForm.email} onChange={(event) => setDriverForm((value) => ({ ...value, email: event.target.value }))} placeholder="Driver email" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white" />
                <input aria-label="Phone (optional)" type="tel" value={driverForm.phone} onChange={(event) => setDriverForm((value) => ({ ...value, phone: event.target.value }))} placeholder="Phone (optional)" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white" />
                <input aria-label="CNIC (optional)" type="text" value={driverForm.cnic} onChange={(event) => setDriverForm((value) => ({ ...value, cnic: event.target.value }))} placeholder="CNIC (optional)" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white" />
                <select aria-label="Usual vehicle" value={driverForm.usualVehicleId} onChange={(event) => setDriverForm((value) => ({ ...value, usualVehicleId: event.target.value }))} className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white"><option value="">Usual vehicle (optional)</option>{coasters.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.coaster_number} · {vehicle.vehicle_type ?? 'van'}</option>)}</select>
                <button type="button" disabled={creatingDriver || !driverForm.fullName.trim() || !driverForm.email.trim()} onClick={() => void handleCreateDriver()} className="rounded-xl bg-yellow-400 px-4 py-3 text-sm font-semibold text-zinc-950 disabled:opacity-50">{creatingDriver ? 'Sending invitation…' : 'Create driver account'}</button>
                <p className="text-xs text-zinc-500">The invitation link lets the driver set a password securely. No password is stored or shared here.</p>
              </div>
            </section>}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
              <h2 className="mb-4 text-xl font-semibold text-white">Driver accounts ({drivers.length})</h2>
              <DriverList
                supabase={supabase}
                drivers={drivers}
                coasters={coasters}
                canEdit={canEditOps}
                tripsFor={(id) => attendanceMonthRows.filter((row) => row.driver_id === id && row.attendance_status !== null).length}
                onToggle={(driver) => void handleToggleDriver(driver)}
                onSaved={(driver) => setDrivers((current) => current.map((item) => (item.id === driver.id ? driver : item)))}
              />
            </section>
          </div>
        )}

        {activeTab === 'assignments' && <AssignmentsTab canEdit={canEditOps} students={students} routes={routes} coasters={coasters} drivers={drivers} todayAssignments={todayAssignments} assignDate={assignDate} setAssignDate={setAssignDate} />}

        {activeTab === 'departures' && <DeparturesTab canEdit={canEditOps} students={students} departureSelections={departureSelections} departureGroups={departureGroups} departureSlots={departureSlots} departureStatusError={departureStatusError} slotDate={slotDate} setSlotDate={setSlotDate} selectedDepartureIds={selectedDepartureIds} setDepartureGroups={setDepartureGroups} setDepartureSlots={setDepartureSlots} slotsLoadedFrom={slotsLoadedFrom} setSlotsLoadedFrom={setSlotsLoadedFrom} logAdminActivity={logAdminActivity} />}

        {activeTab === 'attendance' && (
          <div className="space-y-6">
            <AbsenceAlerts supabase={supabase} students={students} />
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Driver-reported trip record</p><h2 className="mt-1 text-xl font-semibold text-white">Trip attendance</h2><p className="mt-1 text-sm text-zinc-400">Record who boarded for each student assigned to the selected date.</p></div>
                <label className="text-xs text-zinc-400">Trip date<input aria-label="Trip date" type="date" value={attendanceDate} onChange={(event) => { setAttendanceDate(event.target.value); setAttendanceMonth(event.target.value.slice(0, 7)); }} className="mt-1 block rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white" /></label>
              </div>
              {attendanceError && <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{attendanceError}</p>}
              {attendanceRows.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">No students have been assigned to a trip on this date.</p> : <div className="mt-4 space-y-2">{attendanceRows.map((row) => { const student = students.find((item) => item.id === row.student_id); return <div key={row.student_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3"><div><p className="font-medium text-white">{student?.full_name ?? 'Student record unavailable'}</p><p className="text-xs text-zinc-500">{student?.routes?.name ?? 'Route not assigned'} · {student?.institution ?? 'Institution not set'} · {row.driver_name ?? 'Driver not assigned'}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${row.attendance_status === 'present' ? 'bg-emerald-500/15 text-emerald-200' : row.attendance_status === 'absent' ? 'bg-red-500/15 text-red-200' : 'bg-zinc-800 text-zinc-400'}`}>{row.attendance_status === 'present' ? 'Present' : row.attendance_status === 'absent' ? 'Absent' : 'Awaiting driver'}</span></div>; })}</div>}
            </section>

            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold text-white">Monthly attendance report</h2><p className="mt-1 text-sm text-zinc-400">Trip attendance totals for each student.</p></div><label className="text-xs text-zinc-400">Month<input aria-label="Report month" type="month" value={attendanceMonth} onChange={(event) => setAttendanceMonth(event.target.value)} className="mt-1 block rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white" /></label></div>
              <ul className="divide-y divide-zinc-800 sm:hidden">{students.map((student) => { const records = attendanceMonthRows.filter((row) => row.student_id === student.id); const present = records.filter((row) => row.attendance_status === 'present').length; const absent = records.filter((row) => row.attendance_status === 'absent').length; return <li key={student.id} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="truncate font-medium text-zinc-200">{student.full_name}</p><p className="text-xs text-zinc-500">{present + absent} / {records.length} trips recorded</p></div><p className="shrink-0 text-sm"><span className="text-emerald-300">{present} present</span><span className="text-zinc-600"> · </span><span className="text-red-300">{absent} absent</span></p></li>; })}</ul>
              <div className="hidden overflow-x-auto sm:block"><table className="w-full min-w-[36rem] text-left text-sm"><thead className="text-xs uppercase text-zinc-500"><tr><th className="pb-2">Student</th><th className="pb-2">Trips recorded</th><th className="pb-2">Present</th><th className="pb-2">Absent</th></tr></thead><tbody className="divide-y divide-zinc-800">{students.map((student) => { const records = attendanceMonthRows.filter((row) => row.student_id === student.id); const present = records.filter((row) => row.attendance_status === 'present').length; const absent = records.filter((row) => row.attendance_status === 'absent').length; return <tr key={student.id}><td className="py-2.5"><p className="font-medium text-zinc-200">{student.full_name}</p><p className="text-xs text-zinc-500">{student.cnic_last4 || student.email}</p></td><td className="py-2.5 text-zinc-300">{present + absent} / {records.length}</td><td className="py-2.5 text-emerald-300">{present}</td><td className="py-2.5 text-red-300">{absent}</td></tr>; })}</tbody></table></div>
            </section>
          </div>
        )}

        {activeTab === 'fees' && (
          <div className="space-y-5">
            {(() => {
              const monthKey = `${feeReportMonth}-01`;
              const monthPayments = feePayments.filter((payment) => payment.fee_month === monthKey);
              const paidIds = new Set(monthPayments.map((payment) => payment.student_id));
              const activeStudents = students.filter((student) => student.status === 'active');
              const expected = activeStudents.reduce((sum, student) => sum + (routes.find((route) => route.id === student.route_id)?.price ?? 0), 0);
              const collected = monthPayments.reduce((sum, payment) => sum + Number(payment.amount), 0);
              const unpaid = activeStudents.filter((student) => !paidIds.has(student.id));
              const visibleUnpaid = unpaid.filter((student) => `${student.full_name} ${student.email} ${student.institution ?? ''}`.toLowerCase().includes(feeSearch.toLowerCase()));
              const overdueDays = (student: Student) => {
                const due = student.fee_due_date ?? `${feeReportMonth}-01`;
                return Math.max(0, Math.floor((Date.now() - new Date(`${due}T00:00:00`).getTime()) / 86400000));
              };
              return <>
                <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Monthly collection</p><h2 className="mt-1 text-xl font-semibold text-white">Fee collection dashboard</h2><p className="mt-1 text-sm text-zinc-400">Expected fees are calculated from active route assignments.</p></div><label className="text-xs text-zinc-400">Month<input type="month" value={feeReportMonth} onChange={(event) => setFeeReportMonth(event.target.value)} className="mt-1 block rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white" /></label></div>
                  <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><p className="text-xs text-zinc-500">Expected</p><p className="mt-1 text-2xl font-bold text-white">{formatPkr(expected)}</p></div><div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><p className="text-xs text-zinc-500">Collected this month</p><p className={`mt-1 text-2xl font-bold ${collected ? 'text-emerald-300' : 'text-white'}`}>{formatPkr(collected)}</p></div><div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><p className="text-xs text-zinc-500">Unpaid</p><p className="mt-1 text-2xl font-bold text-amber-200">{unpaid.length} students</p></div></div>
                  <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={downloadMonthlyInvoice} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-semibold text-zinc-950">Export monthly invoice CSV</button><button type="button" onClick={() => void handleFeeReminders(unpaid.map((student) => student.id))} disabled={!unpaid.length} className="rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-200 disabled:opacity-40">WhatsApp unpaid students</button></div>
                  {feeReportMonth !== getPakistanDate().slice(0, 7) && <p className="mt-3 text-xs text-zinc-500">Historical months are read-only. Payment updates are recorded in the current month.</p>}
                </section>
                <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold text-white">Unpaid students ({unpaid.length})</h2><p className="text-sm text-zinc-400">Days overdue are counted from the due date, or the first of the selected month.</p></div><input aria-label="Search unpaid students" value={feeSearch} onChange={(event) => setFeeSearch(event.target.value)} placeholder="Search unpaid students" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600" /></div>
                  <div className="space-y-3">{visibleUnpaid.map((student) => <article key={student.id} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium text-white">{student.full_name}</p><p className="text-xs text-zinc-400">{student.institution ?? 'University not set'} · {student.routes?.name ?? 'No route'} · PKR {(routes.find((route) => route.id === student.route_id)?.price ?? 0).toLocaleString()}</p><p className={`mt-1 text-xs ${overdueDays(student) > 0 ? 'text-red-300' : 'text-amber-200'}`}>{overdueDays(student)} days overdue</p></div><div className="flex gap-2"><button type="button" onClick={() => void handleFeeReminders([student.id])} className="rounded-lg border border-emerald-700/60 px-3 py-2 text-xs font-semibold text-emerald-200">WhatsApp reminder</button><button type="button" disabled={savingFeeStudent === student.id || feeReportMonth !== getPakistanDate().slice(0, 7)} onClick={() => void handleMarkStudentPaid(student.id)} className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-40">{savingFeeStudent === student.id ? 'Saving…' : 'Mark paid'}</button></div></div>{student.payment_proof_url && <details className="mt-3"><summary className="cursor-pointer text-xs font-medium text-yellow-300">View payment proof</summary><div className="mt-3 max-w-xl"><ProofViewer value={student.payment_proof_url} label={`${student.full_name} payment proof`} /></div></details>}</article>)}{visibleUnpaid.length === 0 && <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">No unpaid students match this search.</p>}</div>
                </section>
                <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5"><h2 className="mb-3 text-xl font-semibold text-white">Payment history by student</h2><ul className="divide-y divide-zinc-800 sm:hidden">{feePayments.slice(0, 100).map((payment) => <li key={payment.student_id + payment.fee_month} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="truncate text-zinc-200">{students.find((student) => student.id === payment.student_id)?.full_name ?? 'Student'}</p><p className="text-xs text-zinc-500">{monthLabel(payment.fee_month)} · recorded {shortDate(getPakistanDate(new Date(payment.recorded_at)))}</p></div><p className="shrink-0 text-sm text-emerald-300">PKR {Number(payment.amount).toLocaleString()}</p></li>)}</ul><div className="hidden overflow-x-auto sm:block"><table className="w-full min-w-[34rem] text-left text-sm"><thead className="text-xs uppercase text-zinc-500"><tr><th className="pb-2">Student</th><th className="pb-2">Fee month</th><th className="pb-2">Amount</th><th className="pb-2">Recorded</th></tr></thead><tbody className="divide-y divide-zinc-800">{feePayments.slice(0, 100).map((payment) => <tr key={payment.student_id + payment.fee_month}><td className="py-2.5 text-zinc-200">{students.find((student) => student.id === payment.student_id)?.full_name ?? 'Student'}</td><td className="py-2.5 text-zinc-300">{monthLabel(payment.fee_month)}</td><td className="py-2.5 text-emerald-300">PKR {Number(payment.amount).toLocaleString()}</td><td className="py-2.5 text-zinc-400">{shortDate(getPakistanDate(new Date(payment.recorded_at)))}</td></tr>)}</tbody></table></div>{feePayments.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">No monthly payment history yet.</p>}</section>
              </>;
            })()}
          </div>
        )}

        {activeTab === 'messages' && <MessagesTab helpMessages={helpMessages} setHelpMessages={setHelpMessages} openMessages={openMessages} unreadMessages={unreadMessages} logAdminActivity={logAdminActivity} />}

        {activeTab === 'insights' && <InsightsTab canSeeMoney={staffRole !== 'operations'} />}
        {activeTab === 'activity' && (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
            <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-xl font-semibold text-white">Admin activity</h2><p className="text-sm text-zinc-400">Recent actions recorded for the admin team.</p></div><button type="button" onClick={async () => { const { data } = await supabase.from('admin_activity_log').select('id, action, details, created_at').order('created_at', { ascending: false }).limit(100); if (data) setActivityEntries(data as ActivityEntry[]); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300">Refresh</button></div>
            {activityEntries.length === 0 ? <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">Activity will appear here as admins manage applications, fees, messages, and departure slots.</p> : <ol className="space-y-2">{activityEntries.map((entry) => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3"><span className="text-sm text-zinc-200">{entry.action}{entry.details.count ? ` · ${entry.details.count} students` : ''}{entry.details.student_name ? ` · ${entry.details.student_name}` : ''}{entry.details.title ? ` · ${entry.details.title}` : ''}{entry.details.group ? ` · ${entry.details.group}` : ''}</span><span className="ml-auto flex flex-col items-end gap-1"><span className="text-[10px] text-zinc-500">{String(entry.details.admin ?? 'Admin')}</span><time className="text-xs text-zinc-500">{new Date(entry.created_at).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}</time></span></li>)}</ol>}
          </section>
        )}

        {activeTab === 'announcements' && <AnnouncementsTab canEdit={canEditOps} notifications={notifications} notificationTotal={notificationTotal} departureGroups={departureGroups} universities={universities} setNotifications={setNotifications} setNotificationTotal={setNotificationTotal} logAdminActivity={logAdminActivity} />}

        {activeTab === 'holidays' && <HolidaysTab canEdit={canEditOps} holidays={holidays} setHolidays={setHolidays} />}

        {activeTab === 'vehicles' && <VehiclesTab canEdit={canEditOps} routes={routes} coasters={coasters} setCoasters={setCoasters} todayAssignments={todayAssignments} drivers={drivers} query={vanQuery} adding={addingVan} onAdding={setAddingVan} />}

        {activeTab === 'pricing' && <PricingTab routes={routes} setRoutes={setRoutes} />}
        </div>
        </main>
      </div>
      <AdminBottomBar groups={navGroups} activeGroup={activeNavGroup} onOpenTab={changeTab} />
    </div>
  );
}
