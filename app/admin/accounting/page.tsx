'use client';

import BrandLoader from '@/components/ui/brand-loader';
import Logo from '@/components/brand/logo';
import Icon, { IconTile, type IconName } from '@/components/ui/icons';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useToaster } from '@/components/ui/toast';
import { failText } from '@/lib/offline';
import { getPakistanDate, getPakistanWeekStart } from '@/lib/date/pakistan';
import { formatPkr } from '@/lib/money';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { collectedIn, lastMonths, monthName, nextMonth, periodCosts, routeRevenue, type Payment, type VanRow } from '@/lib/admin/accounting';

type Route = { id: string; name: string; price: number };
type Expense = {
  id: string;
  route_id: string | null;
  category: string;
  amount: number;
  description: string;
  expense_date: string;
  month: string;
};
type Student = {
  id: string;
  full_name: string;
  fee_status: string;
  route_id: string | null;
  status: string;
  wants_ac: boolean | null;
  fee_start_date: string | null;
};

type TabKey = 'overview' | 'routes' | 'expenses' | 'trends';

const CATEGORIES = [
  'Fuel',
  'Driver Salary',
  'Maintenance',
  'Tolls',
  'Rent',
  'Other',
];

const formatPKR = formatPkr;

function formatExpenseDate(dateString: string) {
  if (!dateString.includes('-')) return dateString;

  const [year, month, day] = dateString.split('-').map(Number);
  if (!year || !month || !day) return dateString;

  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  return `${day} ${monthNames[month - 1]} ${year}`;
}

export default function AccountingDashboard() {
  // The same day or night choice as the dashboard. The loader covers the first paint.
  const [theme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      return window.localStorage.getItem('eagle-admin-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [routes, setRoutes] = useState<Route[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [vanCosts, setVanCosts] = useState<VanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<'monthly' | 'weekly'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  /** "December 2026" labels, newest first, and the same months as "2026-12-01". */
  const [monthOptions, setMonthOptions] = useState<string[]>([]);
  const [monthIsos, setMonthIsos] = useState<string[]>([]);
  const [week, setWeek] = useState({
    start: '',
    end: '',
    label: '',
  });

  // Expense form
  const [expenseForm, setExpenseForm] = useState({
    route_id: '',
    category: 'Fuel',
    amount: '',
    description: '',
    expense_date: '',
    month: '',
  });
  const [addingExpense, setAddingExpense] = useState(false);
  const [expenseSuccess, setExpenseSuccess] = useState(false);

  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const say = useToaster();

  useEffect(() => {
    // Counted from the 1st of this month in Pakistan, so the 29th–31st never
    // skip a shorter month or list one twice.
    const isos = lastMonths(getPakistanDate());
    const monthList = isos.map(monthName);
    const thisMonthName = monthList[0];
    const start = new Date(`${getPakistanWeekStart()}T00:00:00Z`);
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);

    /* eslint-disable react-hooks/set-state-in-effect */
    setSelectedMonth((current) => current || thisMonthName);
    setMonthOptions(monthList);
    setMonthIsos(isos);
    setWeek({
      start: start.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
      label: `${start.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}`,
    });
    setExpenseForm((current) => ({
      ...current,
      expense_date: current.expense_date || getPakistanDate(),
      month: current.month || thisMonthName,
    }));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (!monthIsos.length) return;
    const init = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.push('/admin/login');
        return;
      }
      const { data: adminCheck } = await supabase
        .from('admin_users')
        .select('id')
        .eq('id', session.user.id)
        .single();
      if (!adminCheck) {
        router.push('/admin/login');
        return;
      }

      // Only the six months on screen, read a page at a time so no list
      // stops at 1,000 rows.
      const from = monthIsos[monthIsos.length - 1];
      const until = nextMonth(monthIsos[0]);
      const labels = monthIsos.map(monthName);
      const [routeRows, expenseRows, studentRows, paymentRows, vanRows] = await Promise.all([
        supabase.from('routes').select('id, name, price'),
        fetchAll<Expense>((a, b) => supabase.from('expenses').select('*').in('month', labels).order('expense_date', { ascending: false }).order('id').range(a, b)),
        fetchAll<Student>((a, b) =>
          supabase.from('profiles').select('id, full_name, fee_status, route_id, status, wants_ac, fee_start_date').eq('role', 'student').eq('status', 'active').order('id').range(a, b),
        ),
        fetchAll<Payment>((a, b) => supabase.from('fee_payments').select('student_id, amount, fee_month, paid_on').gte('paid_on', from).lt('paid_on', until).order('id').range(a, b)),
        fetchAll<VanRow>((a, b) => supabase.from('vehicle_expenses').select('id, kind, amount_pkr, expense_date, note').gte('expense_date', from).lt('expense_date', until).order('id').range(a, b)),
      ]);

      if (routeRows.data) setRoutes(routeRows.data as Route[]);
      setExpenses(expenseRows.data);
      setStudents(studentRows.data);
      setPayments(paymentRows.data);
      // The van log needs the driver app update; without it there is nothing to add.
      setVanCosts(vanRows.error ? [] : vanRows.data);
      const failed = routeRows.error ?? expenseRows.error ?? studentRows.error ?? paymentRows.error;
      setLoadError(failed ? 'Some figures could not load. Check your connection and reload.' : '');
      setLoading(false);
    };
    void init();
  }, [monthIsos, router, supabase]);

  const handleAddExpense = async () => {
    if (!expenseForm.amount || !expenseForm.expense_date) return;
    setAddingExpense(true);

    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      say('error', 'Your sign-in expired. Sign in again.');
      setAddingExpense(false);
      return;
    }

    const { data, error } = await supabase
      .from('expenses')
      .insert({
        route_id: expenseForm.route_id || null,
        category: expenseForm.category,
        amount: parseInt(expenseForm.amount),
        description: expenseForm.description,
        expense_date: expenseForm.expense_date,
        month: expenseForm.month,
        created_by: session.user.id,
      })
      .select()
      .single();

    if (error || !data) {
      // Keep what was typed so it can be sent again.
      say('error', failText('Couldn’t add the expense', error?.message));
      setAddingExpense(false);
      return;
    }
    setExpenses((prev) => [data, ...prev]);

    setExpenseForm((current) => ({
      ...current,
      route_id: '',
      category: 'Fuel',
      amount: '',
      description: '',
      expense_date:
        current.expense_date || getPakistanDate(),
      month:
        current.month ||
        new Date().toLocaleString('en-PK', {
          month: 'long',
          year: 'numeric',
        }),
    }));

    setExpenseSuccess(true);
    setTimeout(() => setExpenseSuccess(false), 3000);
    setAddingExpense(false);
  };

  const handleDeleteExpense = async (id: string) => {
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    if (error) return say('error', failText('Couldn’t delete the expense', error.message));
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  };

  // The period on screen. A week shows that week's costs against the fees
  // recorded for the month it starts in.
  const selectedIso = monthIsos[monthOptions.indexOf(selectedMonth)] ?? monthIsos[0] ?? '';
  const feeMonth = view === 'monthly' ? selectedIso : `${week.start.slice(0, 7)}-01`;
  const filteredExpenses =
    view === 'monthly'
      ? expenses.filter((e) => e.month === selectedMonth)
      : expenses.filter(
          (e) => e.expense_date >= week.start && e.expense_date <= week.end,
        );
  const filteredVan =
    view === 'monthly'
      ? vanCosts.filter((v) => v.expense_date >= selectedIso && v.expense_date < nextMonth(selectedIso || '2000-01-01'))
      : vanCosts.filter((v) => v.expense_date >= week.start && v.expense_date <= week.end);
  const monthPayments = payments.filter((p) => p.paid_on.slice(0, 7) === feeMonth.slice(0, 7));
  // Who has paid the fee that came due this month; money counts when it arrived.
  const dueFees = payments.filter((p) => p.fee_month === feeMonth);
  const paidIds = new Set(dueFees.map((p) => p.student_id));
  // Students whose first fee comes after this month aren't expected to pay yet.
  const payers = students.filter((s) => paidIds.has(s.id) || !(feeMonth === monthIsos[0] && s.fee_start_date && s.fee_start_date >= nextMonth(feeMonth)));

  // Revenue calculations
  const getRouteRevenue = (routeId: string) => {
    const route = routes.find((r) => r.id === routeId);
    return route
      ? routeRevenue(route, payers, monthPayments, dueFees)
      : { expected: 0, collected: 0, students: 0, paid: 0, unpaid: 0 };
  };

  const totalExpected = routes.reduce(
    (sum, r) => sum + getRouteRevenue(r.id).expected,
    0,
  );
  const totalCollected = collectedIn(payments, feeMonth);
  const costs = periodCosts(filteredVan, filteredExpenses, routes.map((r) => r.id));
  const totalExpenses = costs.total;
  const netProfit = totalCollected - totalExpenses;
  const leakage = Math.max(0, totalExpected - dueFees.reduce((sum, p) => sum + Number(p.amount), 0));
  const unpaidCount = payers.filter((s) => !paidIds.has(s.id)).length;

  // Expenses by category: the van log and the office's list, counted once.
  const expensesByCategory = costs.lines
    .map((line) => ({ category: line.label, amount: line.amount }))
    .sort((a, b) => b.amount - a.amount);

  const maxExpense = Math.max(...expensesByCategory.map((c) => c.amount), 1);

  // Route P&L
  const routePnL = routes.map((route) => {
    const rev = getRouteRevenue(route.id);
    const totalCost = costs.forRoute(route.id);
    return {
      ...route,
      ...rev,
      expenses: totalCost,
      profit: rev.collected - totalCost,
      margin:
        rev.collected > 0
          ? Math.round(((rev.collected - totalCost) / rev.collected) * 100)
          : 0,
    };
  });

  const maxRevenue = Math.max(...routePnL.map((r) => r.collected), 1);

  // Trend: the last six months, oldest first, from the same records.
  const trendData = [...monthIsos].reverse().map((iso) => {
    const revenue = collectedIn(payments, iso);
    const spent = periodCosts(
      vanCosts.filter((v) => v.expense_date >= iso && v.expense_date < nextMonth(iso)),
      expenses.filter((e) => e.month === monthName(iso)),
      [],
    ).total;
    return {
      label: monthName(iso).split(' ')[0].slice(0, 3),
      revenue,
      expenses: spent,
      profit: revenue - spent,
    };
  });

  const maxTrend = Math.max(
    ...trendData.flatMap((d) => [d.revenue, d.expenses]),
    1,
  );

  if (loading)
    return <BrandLoader label="Loading accounts" detail="Adding up fees and expenses" preview="admin" app="admin" />;

  return (
    <div className="admin-shell min-h-screen text-white" data-admin-theme={theme}>
      {/* Navbar */}
      <nav className="sticky top-0 z-50 ee-admin-side border-b border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push('/admin/dashboard')}
              aria-label="Back to admin dashboard"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-400 transition hover:bg-zinc-700 hover:text-white"
            >
              <Icon name="arrow-left" size={17} />
            </button>
            <Logo size={42} subtitle="Accounting" />
          </div>

          {/* Period toggle */}
          <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
            <div className="flex gap-1 bg-zinc-900 border border-zinc-800 rounded-xl p-1">
              {(['monthly', 'weekly'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${view === v ? 'bg-yellow-400 text-black' : 'text-zinc-400 hover:text-white'}`}
                >
                  {v === 'monthly' ? 'Monthly' : 'Weekly'}
                </button>
              ))}
            </div>
            <button
              onClick={async () => {
                await supabase.auth.signOut();
                router.push('/admin/login');
              }}
              className="whitespace-nowrap px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 text-xs rounded-lg transition border border-zinc-700"
            >
              Log out
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-5">
        {loadError && (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
            {loadError}
          </p>
        )}
        {/* Period selector */}
        {view === 'monthly' && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {monthOptions.map((month) => (
              <button
                key={month}
                onClick={() => setSelectedMonth(month)}
                className={`px-4 py-2 rounded-xl text-xs font-medium border transition whitespace-nowrap ${
                  selectedMonth === month
                    ? 'bg-yellow-400 text-black border-yellow-400'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-600'
                }`}
              >
                {month}
              </button>
            ))}
          </div>
        )}

        {view === 'weekly' && (
          <div className="bg-yellow-400/10 border border-yellow-400/20 rounded-xl px-4 py-2.5 flex items-center gap-2">
            <Icon name="calendar" size={16} className="text-yellow-300" />
            <p className="text-yellow-300 text-sm font-medium">
              Week of {week.label}
            </p>
          </div>
        )}

        {/* Tabs */}
        <div className="ee-tabbar">
          {[
            { key: 'overview', label: 'Overview' },
            { key: 'routes', label: 'Route P&L' },
            { key: 'expenses', label: 'Expenses' },
            { key: 'trends', label: 'Trends' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as TabKey)}
              className={`min-h-9 rounded-xl px-4 py-2 text-sm font-semibold transition whitespace-nowrap ${
                activeTab === tab.key
                  ? 'bg-yellow-400 text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── OVERVIEW ── */}
        {activeTab === 'overview' && (
          <div className="ee-enter space-y-4">
            {/* KPI cards */}
            <div className="ee-stagger grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                {
                  label: 'Expected Revenue',
                  value: totalExpected,
                  icon: 'receipt' as IconName,
                  color: 'text-white',
                  sub: `${students.length} active students`,
                },
                {
                  label: 'Collected',
                  value: totalCollected,
                  icon: 'check' as IconName,
                  color: 'text-emerald-300',
                  sub: `${Math.round((totalCollected / (totalExpected || 1)) * 100)}% collection rate`,
                },
                {
                  label: 'Total Expenses',
                  value: totalExpenses,
                  icon: 'wallet' as IconName,
                  color: 'text-red-400',
                  sub: `${filteredExpenses.length} entries`,
                },
                {
                  label: 'Net Profit',
                  value: netProfit,
                  icon: 'chart' as IconName,
                  color: netProfit >= 0 ? 'text-yellow-400' : 'text-red-400',
                  sub: netProfit >= 0 ? 'Profitable' : 'In loss',
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="ee-lift rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-xs text-zinc-500">{kpi.label}</p>
                    <IconTile name={kpi.icon} tone={kpi.color.includes('red') ? 'red' : kpi.color.includes('emerald') ? 'green' : 'gold'} />
                  </div>
                  <p className={`whitespace-nowrap text-xl font-extrabold tabular-nums sm:text-2xl ${kpi.color}`}>
                    {formatPKR(kpi.value)}
                  </p>
                  <p className="text-zinc-400 text-xs mt-1">{kpi.sub}</p>
                </div>
              ))}
            </div>

            {/* Leakage warning */}
            {leakage > 0 && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-red-400 font-bold">
                    {formatPKR(leakage)} still to collect
                  </p>
                  <p className="text-zinc-400 text-sm mt-0.5">
                    {unpaidCount === 1 ? '1 student has' : `${unpaidCount} students have`} not paid yet
                  </p>
                </div>
                <button
                  onClick={() => router.push('/admin/dashboard?tab=fees')}
                  className="shrink-0 px-4 py-2 border border-[var(--p-line-strong)] bg-[var(--p-card)] text-[var(--p-bad)] hover:border-[var(--p-bad)] text-sm font-bold rounded-xl transition"
                >
                  See who
                </button>
              </div>
            )}

            {/* Revenue vs Collected bar */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
              <p className="text-white font-bold mb-4">Revenue Overview</p>
              <div className="space-y-3">
                {[
                  {
                    label: 'Expected',
                    value: totalExpected,
                    color: 'bg-zinc-600',
                    max: totalExpected,
                  },
                  {
                    label: 'Collected',
                    value: totalCollected,
                    color: 'bg-green-500',
                    max: totalExpected,
                  },
                  {
                    label: 'Expenses',
                    value: totalExpenses,
                    color: 'bg-red-500',
                    max: totalExpected,
                  },
                  {
                    label: 'Net Profit',
                    value: Math.max(netProfit, 0),
                    color: 'bg-yellow-400',
                    max: totalExpected,
                  },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-400">{bar.label}</span>
                      <span className="text-white font-semibold">
                        {formatPKR(bar.value)}
                      </span>
                    </div>
                    <div className="h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${bar.color} rounded-full transition-all duration-700`}
                        style={{
                          width: `${Math.min((bar.value / (bar.max || 1)) * 100, 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Expense breakdown */}
            {expensesByCategory.length > 0 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
                <p className="text-white font-bold mb-4">
                  Expenses by Category
                </p>
                <div className="space-y-3">
                  {expensesByCategory.map((cat) => (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-400">{cat.category}</span>
                        <span className="text-white font-semibold">
                          {formatPKR(cat.amount)}
                        </span>
                      </div>
                      <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-yellow-400 rounded-full transition-all duration-700"
                          style={{
                            width: `${(cat.amount / maxExpense) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── ROUTE P&L ── */}
        {activeTab === 'routes' && (
          <div className="ee-enter space-y-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
              <p className="text-white font-bold text-lg mb-1">
                Profit & Loss Per Route
              </p>
              <p className="text-zinc-500 text-sm mb-5">
                Shared expenses split equally across all routes
              </p>

              {routePnL.map((route) => (
                <div
                  key={route.id}
                  className="bg-zinc-800/60 border border-zinc-700/50 rounded-2xl p-4 mb-3 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white font-bold">{route.name}</p>
                      <p className="text-zinc-500 text-xs">
                        {route.students} students · {route.paid} paid ·{' '}
                        {route.unpaid} unpaid
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold px-3 py-1 rounded-full border ${
                        route.profit >= 0
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          : 'bg-red-500/10 text-red-300 border-red-500/30'
                      }`}
                    >
                      {route.profit >= 0 ? '+' : ''}
                      {formatPKR(route.profit)}
                    </span>
                  </div>

                  {/* Revenue bar */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-500">Revenue collected</span>
                      <span className="text-emerald-300 font-semibold">
                        {formatPKR(route.collected)}
                      </span>
                    </div>
                    <div className="h-2 bg-zinc-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-green-500 rounded-full"
                        style={{
                          width: `${(route.collected / maxRevenue) * 100}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-zinc-700/50 rounded-xl p-2">
                      <p className="text-zinc-500 text-xs">Expected</p>
                      <p className="text-white text-sm font-bold">
                        {formatPKR(route.expected)}
                      </p>
                    </div>
                    <div className="bg-zinc-700/50 rounded-xl p-2">
                      <p className="text-zinc-500 text-xs">Expenses</p>
                      <p className="text-red-400 text-sm font-bold">
                        {formatPKR(route.expenses)}
                      </p>
                    </div>
                    <div className="bg-zinc-700/50 rounded-xl p-2">
                      <p className="text-zinc-500 text-xs">Margin</p>
                      <p
                        className={`text-sm font-bold ${route.margin >= 0 ? 'text-yellow-400' : 'text-red-400'}`}
                      >
                        {route.margin}%
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── EXPENSES ── */}
        {activeTab === 'expenses' && (
          <div className="ee-enter space-y-4">
            {/* Add expense form */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
              <p className="text-white font-bold text-lg">Log Expense</p>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs text-zinc-400">
                    Category
                  </label>
                  <select aria-label="Category"
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({
                        ...prev,
                        category: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-xl text-white text-sm focus:outline-none focus:border-yellow-400 transition"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c} className="bg-zinc-800">
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-zinc-400">
                    Amount (PKR)
                  </label>
                  <input aria-label="Amount (PKR)"
                    type="number"
                    value={expenseForm.amount}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({
                        ...prev,
                        amount: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-xl text-white text-sm placeholder-zinc-600 focus:outline-none focus:border-yellow-400 transition"
                    placeholder="e.g. 15000"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-zinc-400">
                    Route (optional)
                  </label>
                  <select aria-label="Route (optional)"
                    value={expenseForm.route_id}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({
                        ...prev,
                        route_id: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-xl text-white text-sm focus:outline-none focus:border-yellow-400 transition"
                  >
                    <option value="" className="bg-zinc-800">
                      All routes (shared)
                    </option>
                    {routes.map((r) => (
                      <option key={r.id} value={r.id} className="bg-zinc-800">
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-zinc-400">
                    Date
                  </label>
                  <input aria-label="Date"
                    type="date"
                    value={expenseForm.expense_date}
                    onChange={(e) =>
                      setExpenseForm((prev) => ({
                        ...prev,
                        expense_date: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-xl text-white text-sm focus:outline-none focus:border-yellow-400 transition"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-zinc-400">
                  Month
                </label>
                <select aria-label="Month"
                  value={expenseForm.month}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({
                      ...prev,
                      month: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-xl text-white text-sm focus:outline-none focus:border-yellow-400 transition"
                >
                  {monthOptions.map((m) => (
                    <option key={m} value={m} className="bg-zinc-800">
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <input aria-label="Description (optional)"
                type="text"
                value={expenseForm.description}
                onChange={(e) =>
                  setExpenseForm((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
                placeholder="Description (optional)"
                className="w-full px-3 py-2.5 bg-zinc-800 border border-zinc-700 rounded-xl text-white text-sm placeholder-zinc-600 focus:outline-none focus:border-yellow-400 transition"
              />

              {expenseSuccess && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl text-sm">
                  Expense logged successfully.
                </div>
              )}

              <button
                onClick={handleAddExpense}
                disabled={!expenseForm.amount || addingExpense}
                className="w-full bg-yellow-400 hover:bg-yellow-300 text-black font-bold py-3 rounded-xl transition disabled:opacity-30 flex items-center justify-center gap-2"
              >
                {addingExpense ? (
                  <>
                    <svg
                      className="animate-spin h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8v8z"
                      />
                    </svg>
                    Saving...
                  </>
                ) : (
                  'Log Expense →'
                )}
              </button>
            </div>

            {/* Expense list */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-white font-bold">
                  {view === 'monthly' ? selectedMonth : `Week: ${week.label}`}
                </p>
                <p className="text-yellow-400 font-bold text-sm">
                  {formatPKR(totalExpenses)}
                </p>
              </div>

              {filteredVan.length > 0 && filteredExpenses.some((e) => e.category === 'Fuel' || e.category === 'Maintenance') && (
                <p className="text-xs text-zinc-500">
                  Fuel and repairs are counted once: the larger of the drivers&apos; log and the office&apos;s entries.
                </p>
              )}
              {filteredExpenses.length === 0 && filteredVan.length === 0 ? (
                <div className="text-center py-8">
                  <IconTile name="wallet" className="mx-auto mb-3" />
                  <p className="text-zinc-400">
                    No expenses logged for this period
                  </p>
                </div>
              ) : (
                filteredExpenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between bg-zinc-800/60 border border-zinc-700/50 rounded-xl p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-zinc-700 rounded-lg flex items-center justify-center text-sm">
                        {exp.category === 'Fuel'
                          ? '⛽'
                          : exp.category === 'Driver Salary'
                            ? '👨‍✈️'
                            : exp.category === 'Maintenance'
                              ? '🔧'
                              : exp.category === 'Tolls'
                                ? '🛣️'
                                : exp.category === 'Rent'
                                  ? '🏢'
                                  : '📦'}
                      </div>
                      <div>
                        <p className="text-white font-medium text-sm">
                          {exp.category}
                        </p>
                        <p className="text-zinc-500 text-xs">
                          {exp.description ||
                            routes.find((r) => r.id === exp.route_id)?.name ||
                            'All routes'}{' '}
                          · {formatExpenseDate(exp.expense_date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="text-red-400 font-bold text-sm">
                        {formatPKR(exp.amount)}
                      </p>
                      <button
                        onClick={() => handleDeleteExpense(exp.id)}
                        className="w-7 h-7 bg-zinc-700 hover:bg-red-500/10 text-zinc-400 hover:text-red-400 rounded-lg flex items-center justify-center transition text-xs"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))
              )}
              {filteredVan.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between bg-zinc-800/40 border border-zinc-700/40 rounded-xl p-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 bg-zinc-700 rounded-lg flex items-center justify-center text-sm">
                      {row.kind === 'fuel' ? '⛽' : row.kind === 'repair' ? '🔧' : '📦'}
                    </div>
                    <div>
                      <p className="text-white font-medium text-sm">
                        {row.kind === 'fuel' ? 'Fuel' : row.kind === 'repair' ? 'Repair' : 'Other'}{' '}
                        <span className="text-zinc-500 font-normal">· driver log</span>
                      </p>
                      <p className="text-zinc-500 text-xs">
                        {row.note ? `${row.note} · ` : ''}
                        {formatExpenseDate(row.expense_date)}
                      </p>
                    </div>
                  </div>
                  <p className="text-red-400 font-bold text-sm">
                    {formatPKR(row.amount_pkr)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── TRENDS ── */}
        {activeTab === 'trends' && (
          <div className="ee-enter space-y-4">
            {/* 6-month chart */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
              <p className="text-white font-bold text-lg mb-1">6-Month Trend</p>
              <p className="text-zinc-500 text-sm mb-6">
                Revenue vs expenses over the last 6 months
              </p>

              {/* Chart */}
              <div className="flex items-end justify-between gap-2 h-40">
                {trendData.map((d, i) => (
                  <div
                    key={i}
                    className="flex-1 flex flex-col items-center gap-1"
                  >
                    <div
                      className="w-full flex items-end gap-0.5 justify-center"
                      style={{ height: '120px' }}
                    >
                      <div
                        className="flex-1 bg-green-500/70 rounded-t-lg transition-all duration-700"
                        style={{
                          height: `${(d.revenue / maxTrend) * 100}%`,
                          minHeight: d.revenue > 0 ? '4px' : '0',
                        }}
                        title={`Revenue: ${formatPKR(d.revenue)}`}
                      />
                      <div
                        className="flex-1 bg-red-500/70 rounded-t-lg transition-all duration-700"
                        style={{
                          height: `${(d.expenses / maxTrend) * 100}%`,
                          minHeight: d.expenses > 0 ? '4px' : '0',
                        }}
                        title={`Expenses: ${formatPKR(d.expenses)}`}
                      />
                    </div>
                    <p className="text-zinc-500 text-xs">{d.label}</p>
                  </div>
                ))}
              </div>

              {/* Legend */}
              <div className="flex items-center gap-4 mt-4 justify-center">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 bg-green-500/70 rounded" />
                  <p className="text-zinc-400 text-xs">Revenue</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 bg-red-500/70 rounded" />
                  <p className="text-zinc-400 text-xs">Expenses</p>
                </div>
              </div>
            </div>

            {/* Month by month summary */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3">
              <p className="text-white font-bold">Monthly Breakdown</p>
              {trendData.reverse().map((d, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between bg-zinc-800/60 rounded-xl p-3"
                >
                  <p className="text-zinc-300 text-sm font-medium">{d.label}</p>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="text-emerald-300">
                      {formatPKR(d.revenue)}
                    </span>
                    <span className="text-red-400">
                      -{formatPKR(d.expenses)}
                    </span>
                    <span
                      className={`font-bold ${d.profit >= 0 ? 'text-yellow-400' : 'text-red-400'}`}
                    >
                      {d.profit >= 0 ? '+' : ''}
                      {formatPKR(d.profit)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
