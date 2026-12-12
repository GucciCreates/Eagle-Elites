'use client';

import BrandLoader from '@/components/ui/brand-loader';
import Logo from '@/components/brand/logo';
import Icon, { type IconName } from '@/components/ui/icons';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getPakistanDate, getPakistanWeekStart } from '@/lib/date/pakistan';
import dynamic from 'next/dynamic';
import SectionLoading from '@/components/section-loading';
import { notifyWhatsApp } from '@/lib/whatsapp/client';
import { useToaster } from '@/components/ui/toast';
import { normalizePkPhone } from '@/lib/phone';
import { formatPkr } from '@/lib/money';
import { uniqueOptions } from '@/lib/admin/unique-options';
import { sayWhatsAppWith } from '@/components/admin/whatsapp-feedback';
import { monthLabel, Pill, shortDate } from '@/components/admin/kit';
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
/** Phones: keeps the open page's tab in view in the scrolling row. */
const showTab = (tab: HTMLButtonElement | null) => {
  const row = tab?.parentElement;
  if (tab && row) row.scrollTo({ left: tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2 });
};

const TimeOptionsTab = dynamic(() => import('@/components/admin/time-options-tab'), { loading: () => <SectionLoading /> });
const WhatsAppTab = dynamic(() => import('@/components/admin/whatsapp-tab'), { loading: () => <SectionLoading /> });
const ApplicationsTab = dynamic(() => import('@/components/admin/applications-tab'), { loading: () => <SectionLoading /> });
const ProofViewer = dynamic(() => import('@/components/admin/proof-viewer'), { loading: () => <SectionLoading /> });
const PlanTab = dynamic(() => import('@/components/admin/plan-tab'), { loading: () => <SectionLoading /> });
const StaffTab = dynamic(() => import('@/components/admin/staff-tab'), { loading: () => <SectionLoading /> });
const SignupsTab = dynamic(() => import('@/components/admin/signups-tab'), { loading: () => <SectionLoading /> });
const AbsenceAlerts = dynamic(() => import('@/components/admin/absence-alerts'), { loading: () => <SectionLoading /> });
const OperationsSettingsCard = dynamic(() => import('@/components/admin/operations-settings'), { loading: () => <SectionLoading /> });
const DailySummaryCard = dynamic(() => import('@/components/admin/operations-settings').then((mod) => mod.DailySummaryCard), { loading: () => <SectionLoading /> });
const GlobalSearch = dynamic(() => import('@/components/admin/global-search'), { ssr: false });
const PunctualityTab = dynamic(() => import('@/components/admin/punctuality-tab'), { loading: () => <SectionLoading /> });
const ReceiptsTab = dynamic(() => import('@/components/admin/money-tabs').then((mod) => mod.ReceiptsTab), { loading: () => <SectionLoading /> });
const ExpensesTab = dynamic(() => import('@/components/admin/money-tabs').then((mod) => mod.ExpensesTab), { loading: () => <SectionLoading /> });
const ProfitTab = dynamic(() => import('@/components/admin/insight-tabs').then((mod) => mod.ProfitTab), { loading: () => <SectionLoading /> });
const DemandTab = dynamic(() => import('@/components/admin/insight-tabs').then((mod) => mod.DemandTab), { loading: () => <SectionLoading /> });
const SafetyTab = dynamic(() => import('@/components/admin/safety-tabs').then((mod) => mod.SafetyTab), { loading: () => <SectionLoading /> });
const ExtraRidesTab = dynamic(() => import('@/components/admin/safety-tabs').then((mod) => mod.ExtraRidesTab), { loading: () => <SectionLoading /> });
const StopsTab = dynamic(() => import('@/components/admin/safety-tabs').then((mod) => mod.StopsTab), { loading: () => <SectionLoading /> });
const CleanMonthTab = dynamic(() => import('@/components/admin/money-tabs').then((mod) => mod.CleanMonthTab), { loading: () => <SectionLoading /> });
const LeaveTab = dynamic(() => import('@/components/admin/crew-tabs').then((mod) => mod.LeaveTab), { loading: () => <SectionLoading /> });
const DriverPerformanceTab = dynamic(() => import('@/components/admin/crew-tabs').then((mod) => mod.DriverPerformanceTab), { loading: () => <SectionLoading /> });
const PricingTab = dynamic(() => import('@/components/admin/pricing-tab'), { loading: () => <SectionLoading /> });
const VehiclesTab = dynamic(() => import('@/components/admin/vehicles-tab'), { loading: () => <SectionLoading /> });
const HolidaysTab = dynamic(() => import('@/components/admin/holidays-tab'), { loading: () => <SectionLoading /> });
const MessagesTab = dynamic(() => import('@/components/admin/messages-tab'), { loading: () => <SectionLoading /> });
const AnnouncementsTab = dynamic(() => import('@/components/admin/announcements-tab'), { loading: () => <SectionLoading /> });
const OverviewTab = dynamic(() => import('@/components/admin/overview-tab'), { loading: () => <SectionLoading /> });
const AssignmentsTab = dynamic(() => import('@/components/admin/assignments-tab'), { loading: () => <SectionLoading /> });
const DeparturesTab = dynamic(() => import('@/components/admin/departures-tab'), { loading: () => <SectionLoading /> });
const StudentsTab = dynamic(() => import('@/components/admin/students-tab'), { loading: () => <SectionLoading /> });
const InsightsTab = dynamic(() => import('@/components/admin/insights-tab'), { loading: () => <SectionLoading /> });

/** Rows the database returns per request at most; a full page may be cut short. */
const WEEK_PAGE = 1000;

/** Tabs each staff role does not see. The database enforces the same split. */
const HIDDEN_TABS: Record<StaffRole, string[]> = {
  owner: [],
  operations: ['fees', 'pricing', 'receipts', 'clean-month', 'profit'],
  accounts: ['staff'],
};

/**
 * The five admin sections. Phones get them as a bottom bar (with `short`
 * labels), desktops as a sidebar. `more` tabs are rarely needed: the sidebar
 * folds them under "More"; on phones they sit at the end of Setup.
 */
const ADMIN_NAV_GROUPS = [
  { key: 'today', label: 'Today', short: 'Today', icon: 'home', tabs: ['overview', 'plan', 'assignments', 'attendance', 'departures', 'extra-rides', 'schedule'], more: [] },
  { key: 'riders', label: 'Riders', short: 'Riders', icon: 'users', tabs: ['students', 'applications', 'signups', 'messages', 'punctuality', 'safety'], more: [] },
  { key: 'fleet', label: 'Drivers & vans', short: 'Vans', icon: 'van', tabs: ['drivers', 'vehicles', 'leave', 'performance'], more: [] },
  { key: 'money', label: 'Money', short: 'Money', icon: 'wallet', tabs: ['fees', 'receipts', 'expenses', 'profit', 'clean-month', 'pricing'], more: [] },
  { key: 'setup', label: 'Setup', short: 'Setup', icon: 'settings', tabs: ['settings', 'times', 'holidays', 'stops', 'announcements', 'whatsapp', 'staff'], more: ['insights', 'demand', 'activity'] },
] as const satisfies readonly { key: string; label: string; short: string; icon: IconName; tabs: readonly string[]; more: readonly string[] }[];

const ADMIN_TAB_GROUP = Object.fromEntries(
  ADMIN_NAV_GROUPS.flatMap((group) => [...group.tabs, ...group.more].map((tab) => [tab, group.key])),
) as Record<string, string>;
const MORE_TABS: readonly string[] = ADMIN_NAV_GROUPS.flatMap((group) => group.more);

export default function AdminDashboard() {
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
    const result = await notifyWhatsApp({ event: 'announcement_students', studentIds, title: 'Monthly fee reminder', message: `Our records show your ${feeReportMonth} transport fee is unpaid. Please contact Eagle Elites if you have already paid.` });
    sayWhatsApp(result);
  };

  const downloadMonthlyInvoice = () => {
    const monthStart = `${feeReportMonth}-01`;
    const paidByStudent = new Map(feePayments.filter((payment) => payment.fee_month === monthStart).map((payment) => [payment.student_id, payment]));
    const rows = students.filter((student) => student.status === 'active').map((student) => {
      const paid = paidByStudent.get(student.id);
      const expected = routes.find((route) => route.id === student.route_id)?.price ?? 0;
      const due = student.fee_due_date ?? `${feeReportMonth}-01`;
      const overdue = student.fee_status !== 'paid' ? Math.max(0, Math.floor((Date.now() - new Date(`${due}T00:00:00`).getTime()) / 86400000)) : 0;
      return [student.full_name, student.email, student.institution ?? '', student.routes?.name ?? '', expected, paid ? paid.amount : 0, paid ? 'Paid' : 'Unpaid', overdue];
    });
    const csv = [['Student', 'Email', 'University', 'Route', 'Expected PKR', 'Collected PKR', 'Status', 'Days overdue'], ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `eagle-elites-fees-${feeReportMonth}.csv`;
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

  const allTabs = [
    { key: 'overview', icon: 'home' as IconName, title: 'Today' },
    { key: 'punctuality', icon: 'flag' as IconName, title: 'Punctuality' },
    { key: 'performance', icon: 'star' as IconName, title: 'Driver Ratings' },
    { key: 'demand', icon: 'pin' as IconName, title: 'Demand' },
    { key: 'safety', icon: 'shield' as IconName, title: 'Safety' },
    { key: 'extra-rides', icon: 'seat' as IconName, title: 'Extra Rides' },
    { key: 'stops', icon: 'pin' as IconName, title: 'Stops on the Map' },
    { key: 'leave', icon: 'calendar' as IconName, title: 'Driver Leave' },
    { key: 'receipts', icon: 'receipt' as IconName, title: 'Receipts' },
    { key: 'expenses', icon: 'fuel' as IconName, title: 'Expenses' },
    { key: 'profit', icon: 'chart' as IconName, title: 'Profit by Route' },
    { key: 'clean-month', icon: 'gift' as IconName, title: 'Clean Month' },
    { key: 'plan', icon: 'calendar' as IconName, title: 'Plan a Day' },
    { key: 'staff', icon: 'shield' as IconName, title: 'Staff Roles' },
    { key: 'schedule', icon: 'calendar' as IconName, title: 'Weekly Schedule' },
    { key: 'students', icon: 'users' as IconName, title: 'Students' },
    {
      key: 'applications',
      icon: 'clipboard' as IconName,
      title: 'Applications',
    },
    { key: 'signups', icon: 'mail' as IconName, title: 'Unfinished Sign-ups' },
    { key: 'assignments', icon: 'van' as IconName, title: 'Daily Assignments' },
    { key: 'drivers', icon: 'user' as IconName, title: 'Driver Accounts' },
    { key: 'departures', icon: 'bus' as IconName, title: 'Departures' },
    { key: 'attendance', icon: 'check' as IconName, title: 'Attendance' },
    { key: 'fees', icon: 'wallet' as IconName, title: 'Fees' },
    {
      key: 'messages',
      icon: 'chat' as IconName,
      title: 'Messages',
    },
    { key: 'announcements', icon: 'megaphone' as IconName, title: 'Announcements' },
    { key: 'holidays', icon: 'calendar' as IconName, title: 'Holidays' },
    { key: 'vehicles', icon: 'bus' as IconName, title: 'Vehicles' },
    { key: 'pricing', icon: 'receipt' as IconName, title: 'Pricing' },
    { key: 'times', icon: 'clock' as IconName, title: 'Times' },
    { key: 'whatsapp', icon: 'chat' as IconName, title: 'WhatsApp' },
    { key: 'settings', icon: 'settings' as IconName, title: 'Settings' },
    { key: 'insights', icon: 'chart' as IconName, title: 'Insights' },
    { key: 'activity', icon: 'receipt' as IconName, title: 'Activity Log' },
  ];
  const tabs = allTabs.filter((tab) => !HIDDEN_TABS[staffRole].includes(tab.key) && (tab.key !== 'staff' || staffRole === 'owner'));

  const tabBadge = (key: string) => ({
    overview: students.length,
    schedule: weeklyAssignments.length,
    applications: applications.length,
    students: students.length,
    assignments: todayAssignments.length,
    fees: unpaidCount,
    messages: unreadMessages,
    announcements: notificationTotal,
    departures: Math.max(0, students.filter((student) => student.status === 'active').length - selectedDepartureIds.length),
    drivers: drivers.filter((driver) => driver.active).length,
    attendance: attendanceRows.filter((row) => row.attendance_status === null).length,
    activity: activityEntries.length,
    holidays: holidays.length,
    vehicles: coasters.length,
    pricing: routes.length,
    times: departureGroups.length,
    whatsapp: students.filter((student) => Boolean(normalizePkPhone(student.phone))).length,
    settings: 1,
  }[key] ?? 0);
  const navGroupAttention = (groupKey: string) => ({
    today: 0,
    riders: applications.length + unreadMessages,
    fleet: 0,
    money: staffRole === 'operations' ? 0 : unpaidCount,
    setup: 0,
  }[groupKey] ?? 0);
  const pick = (keys: readonly string[]) => keys.flatMap((key) => tabs.filter((tab) => tab.key === key));
  /** The tabs this staff member sees in a section, in the section's own order (phones: "more" ones last). */
  const tabsOf = (groupKey: string, withMore = true) => {
    const group = ADMIN_NAV_GROUPS.find((item) => item.key === groupKey);
    return group ? pick(withMore ? [...group.tabs, ...group.more] : group.tabs) : [];
  };
  const moreTabs = pick(MORE_TABS);
  const firstTabOf = (groupKey: string) => tabsOf(groupKey)[0]?.key ?? 'overview';

  if (loading) {
    return <BrandLoader label="Loading admin panel" />;
  }

  return (
    <div className="admin-shell min-h-screen bg-[#080b10] text-white" data-admin-theme={theme}>
      <nav className="sticky top-0 z-50 border-b border-white/[0.07] bg-[#0b0f14]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[90rem] items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Logo size={38} subtitle="Admin portal" />
            <h1 className="sr-only">Eagle Elites admin portal</h1>
          </div>

          <div className="flex items-center gap-2">
            <GlobalSearch supabase={supabase} students={students} drivers={drivers} vans={coasters} onOpenTab={changeTab} />
            <button
              type="button"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              onClick={() => setTheme((current) => { const next = current === 'dark' ? 'light' : 'dark'; window.localStorage.setItem('eagle-admin-theme', next); return next; })}
              className="flex h-9 items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              onClick={async () => {
                await supabase.auth.signOut();
                try {
                  localStorage.removeItem('ee-admin-needs-you');
                } catch {
                  // Storage blocked: nothing was saved.
                }
                router.push('/admin/login');
              }}
              aria-label="Log out"
              className="flex h-9 items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
            >
              <Icon name="logout" size={16} />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-[90rem] px-4 pb-28 pt-6 sm:px-6 lg:grid lg:pb-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8 lg:px-8">
        <aside aria-label="Admin sections" className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] space-y-5 overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-900/70 p-3">
            {ADMIN_NAV_GROUPS.map((group) => {
              const attention = navGroupAttention(group.key);
              return (
                <div key={group.key}>
                  <p className="flex items-center justify-between px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                    <span className="flex items-center gap-1.5">
                      <Icon name={group.icon} size={13} />
                      {group.label}
                    </span>
                    {attention > 0 && <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] font-bold tracking-normal text-white">{attention > 99 ? '99+' : attention}</span>}
                  </p>
                  <ul className="space-y-0.5">
                    {tabsOf(group.key, false).map((tab) => {
                      const active = activeTab === tab.key;
                      const badge = tabBadge(tab.key);
                      const urgent = ['applications', 'fees', 'messages'].includes(tab.key) && badge > 0;
                      return (
                        <li key={tab.key}>
                          <button
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            onClick={() => changeTab(tab.key)}
                            className={`group relative flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm transition ${active ? 'bg-yellow-400/[0.12] font-semibold text-yellow-100' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
                          >
                            {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-yellow-400" />}
                            <Icon name={tab.icon} size={17} className={active ? 'text-yellow-300' : 'text-zinc-500 group-hover:text-zinc-300'} />
                            <span className="flex-1 truncate">{tab.title}</span>
                            {urgent && <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{badge > 99 ? '99+' : badge}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {moreTabs.length > 0 && (
              // Rarely needed reports, folded away; open while one of them is showing.
              <details open={MORE_TABS.includes(activeTab)} className="group/more">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2.5 rounded-xl px-3 text-sm text-zinc-400 transition hover:bg-white/[0.04] hover:text-white [&::-webkit-details-marker]:hidden">
                  <Icon name="plus" size={15} className="text-zinc-500 transition group-open/more:rotate-45" />
                  More
                </summary>
                <ul className="mt-0.5 space-y-0.5">
                  {moreTabs.map((tab) => {
                    const active = activeTab === tab.key;
                    return (
                      <li key={tab.key}>
                        <button
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => changeTab(tab.key)}
                          className={`flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm transition ${active ? 'bg-yellow-400/[0.12] font-semibold text-yellow-100' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
                        >
                          <Icon name={tab.icon} size={17} className={active ? 'text-yellow-300' : 'text-zinc-500'} />
                          <span className="flex-1 truncate">{tab.title}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </div>
        </aside>

        <div className="min-w-0">
        <div className="-mx-4 mb-5 px-4 lg:hidden">
          {/* The bottom bar already names the section; just its pages here. */}
          <nav aria-label={`${activeNavGroup} sections`} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {tabsOf(activeNavGroup).map((tab) => (
              <button key={tab.key} ref={activeTab === tab.key ? showTab : undefined} type="button" aria-current={activeTab === tab.key ? 'page' : undefined} onClick={() => changeTab(tab.key)} className={`flex min-h-10 shrink-0 items-center rounded-xl border px-3 text-xs font-medium transition ${activeTab === tab.key ? 'border-yellow-400/40 bg-yellow-400/[0.12] text-yellow-100' : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-white'}`}>
                <Icon name={tab.icon} size={15} className="mr-1.5" />{tab.title}
                {['applications', 'fees', 'messages'].includes(tab.key) && tabBadge(tab.key) > 0 && <span aria-label={`${tabBadge(tab.key)} waiting`} className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{tabBadge(tab.key) > 99 ? '99+' : tabBadge(tab.key)}</span>}
              </button>
            ))}
          </nav>
        </div>

        {isTabPending && <SectionLoading />}

        <div key={activeTab} className="ee-enter">
        {activeTab === 'times' && <TimeOptionsTab groups={departureGroups} />}
        {activeTab === 'whatsapp' && <WhatsAppTab />}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            <OperationsSettingsCard canEdit={staffRole !== 'accounts'} canEditDiscount={staffRole === 'owner'} />
            {staffRole === 'owner' && <DailySummaryCard />}
            {staffRole !== 'operations' && <PaymentSettingsTab />}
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
        {activeTab === 'stops' && <StopsTab canEdit={staffRole !== 'accounts'} />}
        {activeTab === 'plan' && <PlanTab canPublish={staffRole !== 'accounts'} />}
        {activeTab === 'staff' && staffRole === 'owner' && <StaffTab />}
        {activeTab === 'signups' && <SignupsTab />}

        {activeTab === 'overview' && <OverviewTab supabase={supabase} students={students} routes={routes} coasters={coasters} drivers={drivers} holidays={holidays} applications={applications} staffRole={staffRole} todayAssignments={todayAssignments} selectedDepartureIds={selectedDepartureIds} departuresPosted={departureSlots.some((slot) => slot.slot_date === today)} activeStudentCount={activeStudentCount} unreadMessages={unreadMessages} today={today} changeTab={changeTab} setStudentRouteFilter={setStudentRouteFilter} setStudentPage={setStudentPage} />}

        {activeTab === 'schedule' && (
          <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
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

        {activeTab === 'students' && <StudentsTab students={students} routes={routes} departureGroups={departureGroups} universities={universities} studentRouteFilter={studentRouteFilter} setStudentRouteFilter={setStudentRouteFilter} studentPage={studentPage} setStudentPage={setStudentPage} setStudents={setStudents} setFeePayments={setFeePayments} feeReportMonth={feeReportMonth} logAdminActivity={logAdminActivity} />}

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
            <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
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
            </section>
            <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
              <h2 className="mb-4 text-xl font-semibold text-white">Driver accounts ({drivers.length})</h2>
              {drivers.length === 0 ? <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">No driver accounts yet. Create an account to assign trips and enable driver attendance.</p> : <div className="space-y-2">{drivers.map((driver) => { const trips = attendanceMonthRows.filter((row) => row.driver_id === driver.id && row.attendance_status !== null).length; const vehicle = coasters.find((item) => item.id === driver.usual_vehicle_id); return <div key={driver.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3"><div><p className="font-medium text-white">{driver.full_name}</p><p className="text-xs text-zinc-400">{driver.email}{driver.phone ? ` · ${driver.phone}` : ''}{driver.cnic ? ` · CNIC ${driver.cnic}` : ''}</p><p className="mt-1 text-xs text-zinc-500">Usual vehicle: {vehicle?.coaster_number ?? 'Not set'} · {trips} completed trip{trips === 1 ? '' : 's'} this month</p></div><div className="flex items-center gap-2"><Pill tone={driver.active ? 'good' : 'muted'}>{driver.active ? 'Active' : 'Inactive'}</Pill><button type="button" aria-label={`${driver.active ? 'Deactivate' : 'Activate'} ${driver.full_name}`} onClick={() => void handleToggleDriver(driver)} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800">{driver.active ? 'Deactivate' : 'Activate'}</button></div></div>; })}</div>}
            </section>
          </div>
        )}

        {activeTab === 'assignments' && <AssignmentsTab students={students} routes={routes} coasters={coasters} drivers={drivers} todayAssignments={todayAssignments} assignDate={assignDate} setAssignDate={setAssignDate} />}

        {activeTab === 'departures' && <DeparturesTab students={students} departureSelections={departureSelections} departureGroups={departureGroups} departureSlots={departureSlots} departureStatusError={departureStatusError} slotDate={slotDate} setSlotDate={setSlotDate} selectedDepartureIds={selectedDepartureIds} setDepartureGroups={setDepartureGroups} setDepartureSlots={setDepartureSlots} slotsLoadedFrom={slotsLoadedFrom} setSlotsLoadedFrom={setSlotsLoadedFrom} logAdminActivity={logAdminActivity} />}

        {activeTab === 'attendance' && (
          <div className="space-y-6">
            <AbsenceAlerts supabase={supabase} students={students} />
            <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Driver-reported trip record</p><h2 className="mt-1 text-xl font-semibold text-white">Trip attendance</h2><p className="mt-1 text-sm text-zinc-400">Record who boarded for each student assigned to the selected date.</p></div>
                <label className="text-xs text-zinc-400">Trip date<input aria-label="Trip date" type="date" value={attendanceDate} onChange={(event) => { setAttendanceDate(event.target.value); setAttendanceMonth(event.target.value.slice(0, 7)); }} className="mt-1 block rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white" /></label>
              </div>
              {attendanceError && <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-sm text-red-200">{attendanceError}</p>}
              {attendanceRows.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">No students have been assigned to a trip on this date.</p> : <div className="mt-4 space-y-2">{attendanceRows.map((row) => { const student = students.find((item) => item.id === row.student_id); return <div key={row.student_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3"><div><p className="font-medium text-white">{student?.full_name ?? 'Student record unavailable'}</p><p className="text-xs text-zinc-500">{student?.routes?.name ?? 'Route not assigned'} · {student?.institution ?? 'Institution not set'} · {row.driver_name ?? 'Driver not assigned'}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${row.attendance_status === 'present' ? 'bg-emerald-500/15 text-emerald-200' : row.attendance_status === 'absent' ? 'bg-red-500/15 text-red-200' : 'bg-zinc-800 text-zinc-400'}`}>{row.attendance_status === 'present' ? 'Present' : row.attendance_status === 'absent' ? 'Absent' : 'Awaiting driver'}</span></div>; })}</div>}
            </section>

            <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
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
                <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-yellow-300">Monthly collection</p><h2 className="mt-1 text-xl font-semibold text-white">Fee collection dashboard</h2><p className="mt-1 text-sm text-zinc-400">Expected fees are calculated from active route assignments.</p></div><label className="text-xs text-zinc-400">Month<input type="month" value={feeReportMonth} onChange={(event) => setFeeReportMonth(event.target.value)} className="mt-1 block rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white" /></label></div>
                  <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><p className="text-xs text-zinc-500">Expected</p><p className="mt-1 text-2xl font-bold text-white">{formatPkr(expected)}</p></div><div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><p className="text-xs text-zinc-500">Collected this month</p><p className={`mt-1 text-2xl font-bold ${collected ? 'text-emerald-300' : 'text-white'}`}>{formatPkr(collected)}</p></div><div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><p className="text-xs text-zinc-500">Unpaid</p><p className="mt-1 text-2xl font-bold text-amber-200">{unpaid.length} students</p></div></div>
                  <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={downloadMonthlyInvoice} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-semibold text-zinc-950">Export monthly invoice CSV</button><button type="button" onClick={() => void handleFeeReminders(unpaid.map((student) => student.id))} disabled={!unpaid.length} className="rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-200 disabled:opacity-40">WhatsApp unpaid students</button></div>
                  {feeReportMonth !== getPakistanDate().slice(0, 7) && <p className="mt-3 text-xs text-zinc-500">Historical months are read-only. Payment updates are recorded in the current month.</p>}
                </section>
                <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold text-white">Unpaid students ({unpaid.length})</h2><p className="text-sm text-zinc-400">Days overdue are counted from the due date, or the first of the selected month.</p></div><input aria-label="Search unpaid students" value={feeSearch} onChange={(event) => setFeeSearch(event.target.value)} placeholder="Search unpaid students" className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600" /></div>
                  <div className="space-y-3">{visibleUnpaid.map((student) => <article key={student.id} className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium text-white">{student.full_name}</p><p className="text-xs text-zinc-400">{student.institution ?? 'University not set'} · {student.routes?.name ?? 'No route'} · PKR {(routes.find((route) => route.id === student.route_id)?.price ?? 0).toLocaleString()}</p><p className={`mt-1 text-xs ${overdueDays(student) > 0 ? 'text-red-300' : 'text-amber-200'}`}>{overdueDays(student)} days overdue</p></div><div className="flex gap-2"><button type="button" onClick={() => void handleFeeReminders([student.id])} className="rounded-lg border border-emerald-700/60 px-3 py-2 text-xs font-semibold text-emerald-200">WhatsApp reminder</button><button type="button" disabled={savingFeeStudent === student.id || feeReportMonth !== getPakistanDate().slice(0, 7)} onClick={() => void handleMarkStudentPaid(student.id)} className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-40">{savingFeeStudent === student.id ? 'Saving…' : 'Mark paid'}</button></div></div>{student.payment_proof_url && <details className="mt-3"><summary className="cursor-pointer text-xs font-medium text-yellow-300">View payment proof</summary><div className="mt-3 max-w-xl"><ProofViewer value={student.payment_proof_url} label={`${student.full_name} payment proof`} /></div></details>}</article>)}{visibleUnpaid.length === 0 && <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">No unpaid students match this search.</p>}</div>
                </section>
                <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5"><h2 className="mb-3 text-xl font-semibold text-white">Payment history by student</h2><ul className="divide-y divide-zinc-800 sm:hidden">{feePayments.slice(0, 100).map((payment) => <li key={payment.student_id + payment.fee_month} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="truncate text-zinc-200">{students.find((student) => student.id === payment.student_id)?.full_name ?? 'Student'}</p><p className="text-xs text-zinc-500">{monthLabel(payment.fee_month)} · recorded {shortDate(getPakistanDate(new Date(payment.recorded_at)))}</p></div><p className="shrink-0 text-sm text-emerald-300">PKR {Number(payment.amount).toLocaleString()}</p></li>)}</ul><div className="hidden overflow-x-auto sm:block"><table className="w-full min-w-[34rem] text-left text-sm"><thead className="text-xs uppercase text-zinc-500"><tr><th className="pb-2">Student</th><th className="pb-2">Fee month</th><th className="pb-2">Amount</th><th className="pb-2">Recorded</th></tr></thead><tbody className="divide-y divide-zinc-800">{feePayments.slice(0, 100).map((payment) => <tr key={payment.student_id + payment.fee_month}><td className="py-2.5 text-zinc-200">{students.find((student) => student.id === payment.student_id)?.full_name ?? 'Student'}</td><td className="py-2.5 text-zinc-300">{monthLabel(payment.fee_month)}</td><td className="py-2.5 text-emerald-300">PKR {Number(payment.amount).toLocaleString()}</td><td className="py-2.5 text-zinc-400">{shortDate(getPakistanDate(new Date(payment.recorded_at)))}</td></tr>)}</tbody></table></div>{feePayments.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">No monthly payment history yet.</p>}</section>
              </>;
            })()}
          </div>
        )}

        {activeTab === 'messages' && <MessagesTab helpMessages={helpMessages} setHelpMessages={setHelpMessages} openMessages={openMessages} unreadMessages={unreadMessages} logAdminActivity={logAdminActivity} />}

        {activeTab === 'insights' && <InsightsTab canSeeMoney={staffRole !== 'operations'} />}
        {activeTab === 'activity' && (
          <section className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
            <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-xl font-semibold text-white">Admin activity</h2><p className="text-sm text-zinc-400">Recent actions recorded for the admin team.</p></div><button type="button" onClick={async () => { const { data } = await supabase.from('admin_activity_log').select('id, action, details, created_at').order('created_at', { ascending: false }).limit(100); if (data) setActivityEntries(data as ActivityEntry[]); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300">Refresh</button></div>
            {activityEntries.length === 0 ? <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-8 text-center text-sm text-zinc-400">Activity will appear here as admins manage applications, fees, messages, and departure slots.</p> : <ol className="space-y-2">{activityEntries.map((entry) => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3"><span className="text-sm text-zinc-200">{entry.action}{entry.details.count ? ` · ${entry.details.count} students` : ''}{entry.details.student_name ? ` · ${entry.details.student_name}` : ''}{entry.details.title ? ` · ${entry.details.title}` : ''}{entry.details.group ? ` · ${entry.details.group}` : ''}</span><span className="ml-auto flex flex-col items-end gap-1"><span className="text-[10px] text-zinc-500">{String(entry.details.admin ?? 'Admin')}</span><time className="text-xs text-zinc-500">{new Date(entry.created_at).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}</time></span></li>)}</ol>}
          </section>
        )}

        {activeTab === 'announcements' && <AnnouncementsTab notifications={notifications} notificationTotal={notificationTotal} departureGroups={departureGroups} universities={universities} setNotifications={setNotifications} setNotificationTotal={setNotificationTotal} logAdminActivity={logAdminActivity} />}

        {activeTab === 'holidays' && <HolidaysTab holidays={holidays} setHolidays={setHolidays} />}

        {activeTab === 'vehicles' && <VehiclesTab routes={routes} coasters={coasters} setCoasters={setCoasters} todayAssignments={todayAssignments} />}

        {activeTab === 'pricing' && <PricingTab routes={routes} setRoutes={setRoutes} />}
        </div>
        </div>
      </main>

      <nav aria-label="Admin sections" className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.08] bg-[#0b0f14]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {ADMIN_NAV_GROUPS.map((group) => {
            const selected = activeNavGroup === group.key;
            const attention = navGroupAttention(group.key);
            return (
              <li key={group.key}>
                <button
                  type="button"
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => changeTab(firstTabOf(group.key))}
                  className={`relative flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${selected ? 'text-yellow-300' : 'text-zinc-500 hover:text-zinc-200'}`}
                >
                  {selected && <span aria-hidden="true" className="ee-pop absolute top-0 h-0.5 w-8 rounded-full bg-yellow-400" />}
                  <span className="relative">
                    <Icon name={group.icon} size={22} />
                    {attention > 0 && <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[9px] font-bold leading-4 text-white">{attention > 99 ? '99+' : attention}</span>}
                  </span>
                  {group.short}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
