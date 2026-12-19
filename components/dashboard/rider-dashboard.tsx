"use client";

import { everyWhileVisible } from "@/lib/visible-interval";
import { plainError } from "@/lib/offline";
import "@/components/student/student.css";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import BrandLoader from "@/components/ui/brand-loader";
import ConnectionBanner, { useOnline } from "@/components/ui/connection-banner";
import Logo, { Emblem } from "@/components/brand/logo";
import Icon, { type IconName } from "@/components/ui/icons";
import { Sheet, Toast, type StudentToast } from "@/components/student/ui";
import HomeTab, {
  type Banner,
  type TodayRide,
  type Tomorrow,
} from "@/components/student/home-tab";
import WeekTab from "@/components/student/week-tab";
import { joinedOn } from "@/lib/fees";
import PayTab, { type FeePaid, type FeeReceipt } from "@/components/student/pay-tab";
import JoinHome, { LockedCard } from "@/components/student/join-home";
import MeTab from "@/components/student/me-tab";
import RecordCard from "@/components/student/record-card";
import DepartureSlots from "@/components/student/departure-slots";
import { CantMakeItSheet } from "@/components/student/punctuality";
import { formatClock } from "@/lib/settings/operations";
import { pickupOpen } from "@/lib/schedule-cutoffs";
import { CONTACTS } from "@/lib/brand";
import { monthScore, WARN_BELOW, type Strike } from "@/lib/punctuality";
import { useDaysOff } from "@/components/student/use-days-off";
import { useRunRides } from "@/components/student/use-run-rides";
import { useVanLive } from "@/components/student/use-van-live";
import {
  AgreementCard,
  DriverCard,
  GenderCard,
  SafetyCard,
} from "@/components/student/safety";
import { ExtraRidesCard } from "@/components/student/extra-rides";
import { getPostLoginPath } from "@/lib/auth/post-login-path";
import {
  addDays,
  getPakistanDate,
  getPakistanTime,
  getPakistanWeekStart,
  weekStartOf,
  weekdayOf,
} from "@/lib/date/pakistan";
import { createClient } from "@/lib/supabase/client";
import { fetchTimeOptionsForGroup, type TimeOption } from "@/lib/time-options";
import {
  DEFAULT_PAYMENT_SETTINGS,
  fetchPaymentSettings,
  type PaymentSettings,
} from "@/lib/settings/payment";
import type { TripLeg } from "@/lib/ops/trip-messages";
import type { Run } from "@/lib/runs/plan";
import { fetchRuns, runsCoverRider } from "@/lib/runs/timetable";
import { countUnread, isAfter, latestSeen } from "@/lib/student/announcements";
import { activeRide, rateableRide, runLive } from "@/lib/student/run-rides";
import { monthlyFee as monthlyFeeFor } from "@/lib/onboarding/pricing";
import { feeDate, feeState } from "@/lib/fees";
import { clearOfflineShell, registerOfflineShell } from "@/lib/offline-shell";
import {
  activeLeg,
  initials,
  isVanMoving,
  liveTrip,
  monthStart,
  rateableLeg,
  type LiveEvent,
  type RideIssue,
} from "@/lib/student/trip-live";
import {
  formatDate,
  formatTime,
  fromScheduleRows,
  getNextWeekStart,
  type DailyAssignment,
  type DepartureGroup,
  type DepartureSelection,
  type DepartureSlot,
  type Holiday,
  type Notification,
  type PickupPoint,
  type Profile,
  type WeeklySchedule,
  type WeeklyScheduleRow,
} from "@/lib/dashboard/student";

type Tab = "home" | "week" | "pay" | "me";
type Route = { name: string; price: number | null };

const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: "home", label: "Home", icon: "home" },
  { key: "week", label: "My week", icon: "calendar" },
  { key: "pay", label: "Pay", icon: "wallet" },
  { key: "me", label: "Me", icon: "user" },
];

/** Last known route and departure group, per rider, to start loading early. */
const ROUTE_KEY = "ee-rider-route-";
const SEEN_KEY = "ee-announcements-seen";
const missing = (message?: string) =>
  /does not exist|schema cache|could not find/i.test(message ?? "");

/** Sample times for the demo (a 3rd return that doesn't run on Fridays, like the real list). */
function demoTimeOptions(): { arrival: TimeOption[]; departure: TimeOption[] } {
  const option = (kind: "arrival" | "departure", time: string, index: number, weekdays: number[] | null = null): TimeOption => ({
    id: `demo-${kind}-${time}`,
    kind,
    time_value: `${time}:00`,
    label: null,
    group_id: null,
    sort_order: index,
    active: true,
    weekdays,
  });
  return {
    arrival: ["07:15", "09:50", "11:20", "13:20"].map((time, index) => option("arrival", time, index)),
    departure: [
      option("departure", "12:20", 0),
      option("departure", "14:20", 1),
      option("departure", "15:30", 2, [1, 2, 3, 4, 6]),
      option("departure", "17:20", 3),
      option("departure", "19:20", 4),
    ],
  };
}

function demoData(today: string) {
  const now = new Date().toISOString();
  const week = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map(
    (day) => ({
      id: `demo-${day}`,
      day_of_week: day,
      arrival_time: "07:15",
      departure_time: "15:30",
      change_count: 0,
      last_changed_at: now,
      pickup_point_id: "demo-pick-1",
      pickup_points: { name: "G-11 Markaz, metro stop" },
    }),
  );
  const todayName = weekdayOf(today);
  const todayRow = week.find((row) => row.day_of_week === todayName);
  return {
    profile: {
      id: "demo-user",
      full_name: "Ayesha Khan",
      email: "demo@student.eagleselite.com",
      role: "student",
      fee_status: "unpaid",
      status: "active",
      institution: "NUST H-12",
      route_id: "demo-route",
      phone: "+923000000142",
      whatsapp_opt_in: true,
      payment_reference: "EE-NUST-402",
      gender: "female",
      fee_start_date: addDays(today, -32),
      fee_due_date: addDays(today, -1),
    } as Profile,
    route: { name: "Rawalpindi → H-11 / NUST", price: 9500 },
    assignment: todayRow
      ? ({
          id: "demo-assignment",
          driver_id: null,
          driver_name: "Imran Ali",
          driver_contact: "03001112223",
          seat_confirmed: false,
          confirmed_at: now,
          attendance_status: null,
          coasters: { coaster_number: "EE-12" },
        } as DailyAssignment)
      : null,
    week,
    pickupPoints: [
      {
        id: "demo-pick-1",
        name: "G-11 Markaz, metro stop",
        route_id: "demo-route",
      },
      {
        id: "demo-pick-2",
        name: "Faizabad interchange",
        route_id: "demo-route",
      },
    ],
    payments: [
      {
        fee_month: monthStart(addDays(today, -32)),
        period_start: addDays(today, -32),
        amount: 9500,
        paid_on: addDays(today, -31),
      },
    ] as FeePaid[],
    notifications: [
      {
        id: "demo-note",
        title: "Winter timings",
        message: "Morning pickups move 15 minutes later from Monday.",
        type: "info",
        created_at: now,
      },
    ] as Notification[],
    holidays: [
      // Next week's Wednesday: always in view, never the empty Saturday the demo invites you to add.
      { id: "demo-holiday", date: addDays(weekStartOf(today), 9), reason: "Public holiday" },
    ] as Holiday[],
    events: [
      {
        leg: "morning",
        kind: "on_the_way",
        problem_type: null,
        created_at: now,
        resolved_at: null,
      },
    ] as LiveEvent[],
  };
}

export default function RiderDashboard({ demo = false }: { demo?: boolean }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const online = useOnline();
  const [today] = useState(() => getPakistanDate());
  const [now] = useState(() => getPakistanTime());
  const [tab, setTab] = useState<Tab>("home");
  // Each section opens at its top. A layout effect, so a card that scrolls
  // itself into view (My rides, My record) still wins.
  const shownTab = useRef(tab);
  useLayoutEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    window.scrollTo(0, 0);
  }, [tab]);
  const [loading, setLoading] = useState(true);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [assignment, setAssignment] = useState<DailyAssignment | null>(null);
  const [thisWeek, setThisWeek] = useState<WeeklySchedule[]>([]);
  const [nextWeek, setNextWeek] = useState<WeeklySchedule[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [payments, setPayments] = useState<FeePaid[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [classDays, setClassDays] = useState<string[]>([]);
  const [timeOptions, setTimeOptions] = useState<{
    arrival: TimeOption[];
    departure: TimeOption[];
  }>({ arrival: [], departure: [] });
  /** The office's timetable; empty until it makes runs, then times come from them. */
  const [runs, setRuns] = useState<Run[]>([]);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [receipts, setReceipts] = useState<FeeReceipt[]>([]);
  const [receiptsReady, setReceiptsReady] = useState(true);
  const [rated, setRated] = useState<TripLeg[]>([]);
  /** This month's lost points, for the score badge and clean-month bar. */
  const [strikes, setStrikes] = useState<Pick<
    Strike,
    "strike_date" | "points" | "status"
  >[] | null>(null);
  const [ratingsReady, setRatingsReady] = useState(true);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(
    DEFAULT_PAYMENT_SETTINGS,
  );

  const [group, setGroup] = useState<DepartureGroup | null>(null);
  const [slots, setSlots] = useState<DepartureSlot[]>([]);
  const [mySlot, setMySlot] = useState<DepartureSelection | null>(null);
  const [slotId, setSlotId] = useState("");
  const [savingSlot, setSavingSlot] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  // The top bar's score button opens Home at "My record".
  const [recordFocus, setRecordFocus] = useState(false);
  const recordShown = useCallback(() => setRecordFocus(false), []);
  // A day Home asked My week to open for adding a ride (cleared once shown).
  const [addDate, setAddDate] = useState<string | null>(null);
  const clearAddDate = useCallback(() => setAddDate(null), []);
  const [cantOpen, setCantOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const [seenAt, setSeenAt] = useState("");
  // What was already seen when the list was last opened, so the items that
  // were new then keep their "New" tag while the list stays open.
  const [seenBeforeOpen, setSeenBeforeOpen] = useState("");
  const [toast, setToast] = useState<StudentToast | null>(null);
  const toastId = useRef(0);
  // Approved while they were watching: the pass turns gold before the dashboard opens.
  const [approvedHere, setApprovedHere] = useState(false);

  const daysOff = useDaysOff(supabase, profile?.id ?? null, demo);
  // Rides on the office's runs; with none, the older daily list below is used.
  const runDay = useRunRides({
    supabase,
    studentId: demo ? null : (profile?.id ?? null),
    today,
  });
  // A ride called off in time is gone from the day, as on the older list.
  const runRides = runDay.rides.filter((item) => item.status !== "skipped");
  const onRuns = runRides.length > 0;
  const runRide = activeRide(runRides, runDay.events, now);

  const say = useCallback(
    (tone: StudentToast["tone"], text: string, undo?: () => void) => {
      toastId.current += 1;
      setToast({ id: toastId.current, tone, text: tone === "error" ? plainError(text) : text, undo });
    },
    [],
  );
  const closeToast = useCallback(() => setToast(null), []);

  /* ---------------------------------------------------------------- loading */

  // Lets the app open with no signal next time (public/sw.js).
  useEffect(() => registerOfflineShell(), []);
  useEffect(() => {
    const init = async () => {
      try {
        setSeenAt(localStorage.getItem(SEEN_KEY) ?? "");
      } catch {
        /* storage blocked: every announcement counts as new */
      }
      if (demo) {
        const sample = demoData(today);
        setProfile(sample.profile);
        setRoute(sample.route);
        setAssignment(sample.assignment);
        setThisWeek(sample.week);
        setNextWeek(sample.week);
        setPickupPoints(sample.pickupPoints);
        setPayments(sample.payments);
        setNotifications(sample.notifications);
        setHolidays(sample.holidays);
        setClassDays(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
        setTimeOptions(demoTimeOptions());
        setEvents(sample.events);
        setStrikes([]);
        setLoading(false);
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.push("/auth/login");
        return;
      }
      const uid = session.user.id;
      const schedules = (week: string) =>
        supabase
          .from("weekly_schedules")
          .select("*, pickup_points(name)")
          .eq("student_id", uid)
          .eq("week_start", week);

      // Route and group details need the profile's route and group. They
      // rarely change, so the ids from the last visit start these calls
      // alongside the profile: on a slow connection that saves a whole wait.
      const routeBits = (routeId: string | null, groupId: string | null) =>
        Promise.all([
          routeId
            ? supabase
                .from("routes")
                .select("name, price")
                .eq("id", routeId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          groupId
            ? supabase
                .from("departure_groups")
                .select("id, university, department")
                .eq("id", groupId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          routeId
            ? supabase
                .from("pickup_points")
                .select("*")
                .eq("route_id", routeId)
            : supabase.from("pickup_points").select("*"),
        ]);
      // The time lists from before runs: only for riders the runs don't cover.
      const legacyBits = (groupId: string | null) =>
        Promise.all([
          groupId
            ? supabase
                .from("departure_slots")
                .select("*")
                .eq("group_id", groupId)
                .eq("slot_date", today)
                .order("slot_number")
            : Promise.resolve({ data: null }),
          groupId
            ? supabase
                .from("departure_selections")
                .select("*")
                .eq("student_id", uid)
                .eq("selection_date", today)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          fetchTimeOptionsForGroup(supabase, groupId),
        ]);
      let guessed: { route: string | null; group: string | null } | null = null;
      try {
        guessed = JSON.parse(localStorage.getItem(`${ROUTE_KEY}${uid}`) ?? "null");
      } catch {
        guessed = null;
      }
      const guess = guessed ? routeBits(guessed.route ?? null, guessed.group ?? null) : null;

      const [
        profileRes,
        assignmentRes,
        thisWeekRes,
        nextWeekRes,
        paymentsRes,
        newsRes,
        holidaysRes,
        timetableRes,
        receiptsRes,
        ratingsRes,
        settings,
        strikesRes,
        readsRes,
        timetable,
      ] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", uid).single(),
        supabase
          .from("daily_assignments")
          .select("*, coasters(coaster_number)")
          .eq("student_id", uid)
          .eq("assignment_date", today)
          .maybeSingle(),
        schedules(getPakistanWeekStart(0)),
        schedules(getNextWeekStart()),
        supabase
          .from("fee_payments")
          .select("fee_month, period_start, amount, paid_on")
          .eq("student_id", uid)
          .order("fee_month", { ascending: false })
          .limit(12),
        supabase
          .from("notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("holidays")
          .select("*")
          .gte("date", today)
          .order("date")
          .limit(5),
        supabase
          .from("student_timetables")
          .select("*")
          .eq("student_id", uid)
          .maybeSingle(),
        supabase
          .from("fee_receipts")
          .select(
            "id, fee_month, amount_pkr, method, paid_to, paid_on, transaction_id, status, review_note, created_at",
          )
          .eq("student_id", uid)
          .order("created_at", { ascending: false })
          .limit(12),
        supabase
          .from("ride_ratings")
          .select("leg")
          .eq("student_id", uid)
          .eq("trip_date", today),
        fetchPaymentSettings(supabase),
        supabase
          .from("student_strikes")
          .select("strike_date, points, status")
          .eq("student_id", uid)
          .gte("strike_date", monthStart(today)),
        // Missing until migration 20261209000000 is applied; then this
        // device's localStorage is the only record, as before.
        supabase
          .from("notification_reads")
          .select("seen_at")
          .eq("user_id", uid)
          .maybeSingle(),
        fetchRuns(supabase),
      ]);

      const me = profileRes.data as Profile | null;
      if (me) {
        const next = getPostLoginPath(me.status);
        // Never sent the form (the old default status): that comes first.
        const unsent = me.status === "pending" && !me.applied_at;
        if (next !== "/dashboard" || unsent) {
          router.push(unsent ? "/onboarding/profile" : next);
          return;
        }
        setProfile(me);
      }
      if (assignmentRes.data)
        setAssignment(assignmentRes.data as DailyAssignment);
      if (thisWeekRes.data)
        setThisWeek(fromScheduleRows(thisWeekRes.data as WeeklyScheduleRow[]));
      if (nextWeekRes.data)
        setNextWeek(fromScheduleRows(nextWeekRes.data as WeeklyScheduleRow[]));
      if (paymentsRes.data) setPayments(paymentsRes.data as FeePaid[]);
      if (newsRes.data) setNotifications(newsRes.data as Notification[]);
      const savedSeen = readsRes.error ? null : readsRes.data?.seen_at;
      if (savedSeen) setSeenAt((local) => latestSeen(local, savedSeen));
      if (holidaysRes.data) setHolidays(holidaysRes.data as Holiday[]);
      if (timetableRes.data) setClassDays(timetableRes.data.class_days ?? []);
      if (receiptsRes.error)
        setReceiptsReady(!missing(receiptsRes.error.message));
      else setReceipts((receiptsRes.data ?? []) as FeeReceipt[]);
      if (ratingsRes.error) setRatingsReady(false);
      else setRated((ratingsRes.data ?? []).map((row) => row.leg as TripLeg));
      setPaymentSettings(settings);
      setRuns(timetable.runs);
      if (!strikesRes.error)
        setStrikes(
          (strikesRes.data ?? []).map((row) => ({
            ...(row as Strike),
            points: Number(row.points),
          })),
        );

      const groupId = me?.departure_group_id ?? null;
      // Before approval the route is the one they asked for.
      const fresh = { route: me?.route_id ?? me?.requested_route_id ?? null, group: groupId };
      const covered = runsCoverRider(
        timetable.runs,
        me?.route_id ?? null,
        [
          (me as (Profile & { pickup_point_id?: string | null }) | null)?.pickup_point_id,
          ...((thisWeekRes.data ?? []) as WeeklyScheduleRow[]).map((row) => row.pickup_point_id),
          ...((nextWeekRes.data ?? []) as WeeklyScheduleRow[]).map((row) => row.pickup_point_id),
        ],
        timetableRes.data?.class_days ?? [],
      );
      const [[routeRes, groupRes, pickupsRes], [slotsRes, selectionRes, options]] = await Promise.all([
        guess && guessed?.route === fresh.route && guessed?.group === fresh.group
          ? guess
          : routeBits(fresh.route, fresh.group),
        covered
          ? Promise.resolve([{ data: null }, { data: null }, { arrival: [] as TimeOption[], departure: [] as TimeOption[] }] as [{ data: null }, { data: null }, { arrival: TimeOption[]; departure: TimeOption[] }])
          : legacyBits(groupId),
      ]);
      try {
        if (me) localStorage.setItem(`${ROUTE_KEY}${uid}`, JSON.stringify(fresh));
      } catch {
        /* storage blocked: next visit just waits for the profile */
      }
      if (routeRes.data) setRoute(routeRes.data as Route);
      if (groupRes.data) setGroup(groupRes.data as DepartureGroup);
      if (slotsRes.data) setSlots(slotsRes.data as DepartureSlot[]);
      if (selectionRes.data) {
        setMySlot(selectionRes.data as DepartureSelection);
        setSlotId((selectionRes.data as DepartureSelection).slot_id);
      }
      if (pickupsRes.data) setPickupPoints(pickupsRes.data as PickupPoint[]);
      setTimeOptions(options);
      setLoading(false);
    };
    void init();
  }, [demo, router, supabase, today]);

  // Driver updates and this student's own stop ("I'm here", picked up),
  // refreshed while the page is open: every 20 seconds with the van on the
  // road, every 30 otherwise.
  const driverId = assignment?.driver_id ?? null;
  const assignmentId = assignment?.id ?? null;
  const tripRunning = isVanMoving(events);
  useEffect(() => {
    if (demo || !driverId || !assignmentId || onRuns) return;
    const load = () => {
      if (document.hidden) return;
      void supabase
        .from("daily_assignments")
        .select("driver_arrived_at, attendance_status")
        .eq("id", assignmentId)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) return;
          setAssignment((current) =>
            current &&
            (current.driver_arrived_at !== data.driver_arrived_at ||
              current.attendance_status !== data.attendance_status)
              ? { ...current, ...data }
              : current,
          );
        });
      void supabase
        .from("trip_events")
        .select("leg, kind, problem_type, created_at, resolved_at")
        .eq("trip_date", today)
        .eq("driver_id", driverId)
        .order("created_at")
        .then(({ data }) => data && setEvents(data as LiveEvent[]));
    };
    load();
    return everyWhileVisible(load, tripRunning ? 20_000 : 30_000);
  }, [assignmentId, demo, driverId, onRuns, supabase, today, tripRunning]);

  /* ---------------------------------------------------------------- actions */

  const confirmSeat = async () => {
    if (runRide) {
      setConfirming(true);
      const { error } = await supabase
        .from("run_riders")
        .update({ seat_confirmed: true })
        .eq("id", runRide.id);
      if (!error) await runDay.reload();
      setConfirming(false);
      if (error) say("error", "Could not confirm. Try again.");
      else
        say(
          "ok",
          `Seat confirmed. See you at the ${runRide.leg === "morning" ? "stop" : "gate"}!`,
        );
      return;
    }
    if (!assignment) return;
    setConfirming(true);
    const { error } = demo
      ? { error: null }
      : await supabase
          .from("daily_assignments")
          .update({
            seat_confirmed: true,
            confirmed_at: new Date().toISOString(),
          })
          .eq("id", assignment.id);
    setConfirming(false);
    if (error) {
      say("error", "Could not confirm. Try again.");
      return;
    }
    setAssignment({ ...assignment, seat_confirmed: true });
    say("ok", "Seat confirmed. See you at the stop!");
  };

  const saveSlot = async () => {
    if (!slotId || !profile) return;
    setSavingSlot(true);
    const { data, error } = await supabase
      .from("departure_selections")
      .upsert(
        { student_id: profile.id, slot_id: slotId, selection_date: today },
        { onConflict: "student_id,selection_date" },
      )
      .select()
      .single();
    setSavingSlot(false);
    if (error || !data) {
      say(
        "error",
        error && /closed at 10:00/i.test(error.message)
          ? "Choosing a slot for today closed at 10:00 AM."
          : "Could not save your slot. Try again.",
      );
      return;
    }
    setMySlot(data as DepartureSelection);
    say("ok", "Slot chosen. Be at your stop 5–7 minutes early.");
  };

  const saveClassDays = async (days: string[]) => {
    if (!profile) return false;
    const { error } = demo
      ? { error: null }
      : await supabase
          .from("student_timetables")
          .upsert(
            {
              student_id: profile.id,
              class_days: days,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "student_id" },
          );
    if (error) {
      say("error", "Could not save. Try again.");
      return false;
    }
    setClassDays(days);
    say("ok", "Class days saved");
    return true;
  };

  const rate = async (
    leg: TripLeg,
    stars: number,
    issues: RideIssue[],
    note: string,
  ) => {
    if (!profile) return false;
    const { error } = demo
      ? { error: null }
      : await supabase
          .from("ride_ratings")
          .insert({
            student_id: profile.id,
            trip_date: today,
            leg,
            stars,
            issues,
            note: note.trim() || null,
          });
    if (error && !/duplicate|unique/i.test(error.message)) {
      say("error", "Could not send your rating. Try again.");
      return false;
    }
    setRated((list) => [...list, leg]);
    return true;
  };

  /** The application moved on while the page was open. */
  const joinStatus = useCallback(
    (status: string, startDate?: string | null) => {
      if (status === "rejected") {
        router.push("/onboarding/pending");
        return;
      }
      setProfile((current) => current && { ...current, status, fee_start_date: startDate ?? current.fee_start_date });
      setApprovedHere(status === "active");
    },
    [router],
  );

  const saveAc = async (wants: boolean) => {
    if (!profile) return;
    const { error } = demo
      ? { error: null }
      : await supabase.from("profiles").update({ wants_ac: wants }).eq("id", profile.id);
    if (error) {
      say("error", "Could not save. Try again.");
      return;
    }
    setProfile({ ...profile, wants_ac: wants });
    say("ok", wants ? "AC vehicle added" : "Standard vehicle");
  };

  const logout = async () => {
    if (demo) {
      router.push("/");
      return;
    }
    clearOfflineShell();
    await supabase.auth.signOut();
    router.push("/auth/login");
  };

  const openNews = () => {
    setNewsOpen(true);
    setSeenBeforeOpen(seenAt);
    const latest = notifications[0]?.created_at ?? "";
    if (!latest || !isAfter(latest, seenAt)) return;
    setSeenAt(latest);
    try {
      localStorage.setItem(SEEN_KEY, latest);
    } catch {
      /* storage blocked */
    }
    if (!demo && profile)
      void supabase
        .from("notification_reads")
        .upsert({ user_id: profile.id, seen_at: latest, updated_at: new Date().toISOString() })
        .then(() => undefined);
  };

  // One van-position feed for the trip card's mini map and "Where's my van",
  // polled only while either leg is on the road.
  const runNow = runRide ? runLive(runRide, runDay.events) : null;
  const vanMoving = runNow
    ? Boolean(runRide?.trip?.started) && runNow.stage !== "done"
    : Boolean(assignment) &&
    (demo ||
      (["morning", "evening"] as const).some((tripLeg) => {
        const stage = liveTrip({
          events,
          leg: tripLeg,
          attendance: assignment?.attendance_status ?? null,
        }).stage;
        return stage === "left" || stage === "near";
      }));
  const vanLive = useVanLive({
    supabase,
    demo,
    driverId: runRide
      ? (runRide.trip?.driverId ?? null)
      : (assignment?.driver_id ?? null),
    stopId:
      runRide?.stopId ??
      thisWeek.find((row) => row.day_of_week === weekdayOf(today))
        ?.pickup_point_id ?? null,
    active: vanMoving,
  });

  if (loading || !profile)
    return <BrandLoader label="Loading your daily dashboard" preview="boarding-pass" />;

  /* ---------------------------------------------------------------- derived */

  const scheduleFor = (date: string) => {
    const list =
      weekStartOf(date) === getPakistanWeekStart(0)
        ? thisWeek
        : weekStartOf(date) === getNextWeekStart()
          ? nextWeek
          : [];
    return list.find((row) => row.day_of_week === weekdayOf(date)) ?? null;
  };
  const todayRow = scheduleFor(today);
  const tomorrow = addDays(today, 1);
  const tomorrowRow = scheduleFor(tomorrow);
  const holidayOn = (date: string) =>
    holidays.find((holiday) => holiday.date === date) ?? null;
  const pauseToday = daysOff.pausedOn(today);
  // Joining: the form is in, the photos or the office's yes are still to come.
  const joining = !demo && (profile.status !== "active" || approvedHere);
  const fee = feeState(profile, today, daysOff.feeGraceDays);
  const feeMonth = monthStart(fee.due ?? today);
  const feePause = daysOff.pauses.find((pause) => pause.office_hold === "fee") ?? null;
  const liveReceipt = receipts.find(
    (receipt) =>
      receipt.fee_month === feeMonth && receipt.status !== "rejected",
  );
  const owes = !joining && (fee.state === "due" || fee.state === "overdue");
  const unread = countUnread(notifications, seenAt);
  const isSunday = weekdayOf(today) === "Sunday";

  const rideOn = (leg: TripLeg) => runRides.find((item) => item.leg === leg);
  // The other way can have another van: the ticket names it once it differs.
  const otherRide = runRide && runRides.find((item) => item.leg !== runRide.leg);
  const returnVan =
    runRide?.leg === "morning" &&
    otherRide?.trip?.vehicle &&
    otherRide.trip.vehicle !== runRide.trip?.vehicle
      ? otherRide.trip.vehicle
      : null;
  const clock = (time: string | null | undefined) =>
    time ? formatTime(time) : null;
  const ride: TodayRide | null = runRide
    ? {
        pickup: clock(rideOn("morning")?.time ?? todayRow?.arrival_time),
        dropoff: clock(rideOn("evening")?.time ?? todayRow?.departure_time),
        stop: runRide.stop ?? todayRow?.pickup_points?.name ?? null,
        vehicle: runRide.trip?.vehicle ?? null,
        driverName: runRide.trip?.driverName ?? null,
        driverPhone: runRide.trip?.driverPhone ?? null,
        seatConfirmed: runRide.confirmed,
        marked: runRide.status !== "booked",
        pickupAt: rideOn("morning")?.time ?? null,
        arrivedAt: runRide.leg === "morning" ? runRide.arrivedAt : null,
        noVanYet: !runRide.trip,
        returnVan,
      }
    : assignment
    ? {
        pickup: todayRow ? formatTime(todayRow.arrival_time) : null,
        dropoff: todayRow?.departure_time
          ? formatTime(todayRow.departure_time)
          : null,
        stop: todayRow?.pickup_points?.name ?? null,
        vehicle: assignment.coasters?.coaster_number ?? null,
        driverName: assignment.driver_name || null,
        driverPhone: assignment.driver_contact || null,
        seatConfirmed: assignment.seat_confirmed,
        marked: Boolean(assignment.attendance_status),
        pickupAt: todayRow?.arrival_time ?? null,
        arrivedAt: assignment.driver_arrived_at ?? null,
      }
    : null;

  const leg = activeLeg(events, now, Boolean(todayRow?.departure_time));
  const live = runNow
    ? runNow
    : assignment
    ? liveTrip({
        events,
        leg,
        attendance: assignment.attendance_status ?? null,
      })
    : null;

  // "Can't make it today?" until the van reaches the student (mornings only).
  const canCancelToday = runRide
    ? rideOn("morning")?.status === "booked" && now < "12:00"
    : Boolean(
        assignment && !assignment.attendance_status && now < "12:00",
      );

  const holidayToday = holidayOn(today);
  // Tomorrow has no ride yet and picking times for it is still open.
  const canPlanTomorrow =
    Boolean(profile.route_id) &&
    !tomorrowRow &&
    !holidayOn(tomorrow) &&
    !daysOff.pausedOn(tomorrow) &&
    !daysOff.skips.has(tomorrow) &&
    pickupOpen(tomorrow, `${today} ${now}`, daysOff.cutoffs);
  const openTomorrow = () => {
    setAddDate(tomorrow);
    setTab("week");
  };
  const planTomorrow = {
    label: "Add tomorrow’s ride",
    onClick: openTomorrow,
    primary: true,
  };
  // With no ride today, the empty card becomes the next step.
  const noRideToday = !ride && Boolean(profile.route_id) && !holidayToday && !pauseToday && !todayRow;
  const tripNote = ride
    ? null
    : !profile.route_id
      ? {
          title: "Your route isn’t set yet",
          text: "The office assigns your route after checking your stop. Message us if it’s taking long.",
          action: { label: "Message the office", onClick: () => setTab("me") },
        }
      : holidayToday
        ? { title: "No service today", text: holidayToday.reason }
        : pauseToday?.office_hold === "start"
          ? {
              title: `Your rides start on ${feeDate(addDays(pauseToday.end_date, 1))}`,
              text: "Pick your times in My week, so your seat is ready for the first day.",
              action: { label: "Pick my times", onClick: () => setTab("week") },
            }
        : pauseToday?.office_hold === "fee"
          ? {
              title: "Your rides are paused",
              text: "Your fee isn’t paid yet. Rides start again once it is.",
              tone: "paused" as const,
              icon: "wallet" as const,
              action: { label: "Pay now", onClick: () => setTab("pay") },
              secondary: {
                label: "Call the office",
                href: `tel:+${CONTACTS[0].e164}`,
              },
            }
        : pauseToday
          ? {
              title: "Your seat is paused",
              text: `No rides until ${formatDate(pauseToday.end_date)}. Rides start again the day after.`,
              icon: "calendar" as const,
              tone: "paused" as const,
              action: { label: "Manage pause", onClick: () => setTab("week") },
              secondary: {
                label: "Call the office",
                href: `tel:+${CONTACTS[0].e164}`,
              },
            }
          : todayRow
            ? {
                title: `Pickup ${formatTime(todayRow.arrival_time)}`,
                text: "Your van and driver show here once today’s plan is out.",
              }
            : canPlanTomorrow
              ? {
                  title: "No ride today",
                  text: `${isSunday ? "Enjoy your Sunday. " : ""}Add tomorrow’s ride by ${formatClock(daysOff.cutoffs.pickup_cutoff)} to keep a seat.`,
                  action: planTomorrow,
                }
              : {
                  title: "No ride today",
                  text: isSunday
                    ? "Enjoy your Sunday."
                    : "You have no ride planned for today.",
                  action: { label: "Plan my week", onClick: () => setTab("week") },
                };

  const tomorrowHoliday = holidayOn(tomorrow);
  const tomorrowPaused = daysOff.pausedOn(tomorrow);
  const tomorrowSkipped = daysOff.skips.has(tomorrow);
  const tomorrowInfo: Tomorrow = {
    onPlan: canPlanTomorrow ? openTomorrow : undefined,
    when: `${weekdayOf(tomorrow).slice(0, 3)}${tomorrowRow && !tomorrowHoliday && !tomorrowPaused ? ` ${formatTime(tomorrowRow.arrival_time)}` : ""}`,
    text: tomorrowHoliday
      ? `No service: ${tomorrowHoliday.reason}`
      : tomorrowPaused
        ? tomorrowPaused.office_hold === "start"
          ? `Rides start ${feeDate(addDays(tomorrowPaused.end_date, 1))}`
          : "Seat paused"
        : tomorrowRow
          ? null
          : "No ride planned",
    skip:
      tomorrowRow && !tomorrowHoliday && !tomorrowPaused && daysOff.skipsReady
        ? { skipped: tomorrowSkipped, locked: tomorrow < daysOff.earliest }
        : null,
  };

  const toggleTomorrow = async () => {
    const skipping = !tomorrowSkipped;
    const result = await daysOff.toggleSkip(tomorrow);
    if (!result.ok) say("error", result.error);
    else
      say(
        skipping ? "warn" : "ok",
        skipping
          ? "Not riding tomorrow. Your seat is freed."
          : "You’re riding tomorrow.",
        () => void daysOff.toggleSkip(tomorrow),
      );
  };

  // A class day tomorrow with no times picked yet, while picking is still open ("no times, no seat").
  const needsTomorrowTimes =
    !tomorrowRow &&
    !tomorrowHoliday &&
    !tomorrowPaused &&
    !tomorrowSkipped &&
    classDays.includes(weekdayOf(tomorrow)) &&
    pickupOpen(tomorrow, `${today} ${now}`, daysOff.cutoffs);

  const banner: Banner | null = !profile.route_id
    ? null
    : feePause && !liveReceipt
      ? {
          tone: "red",
          icon: "wallet",
          text: pauseToday?.office_hold === "fee" ? "Rides paused until your fee is paid" : "Your fee isn’t paid: rides pause tomorrow",
          action: "Pay",
          onAction: () => setTab("pay"),
        }
      : fee.state !== "paid" && !liveReceipt
      ? {
          // Red only once the days to pay have passed.
          tone: fee.state === "overdue" ? "red" : "gold",
          icon: "wallet",
          text: !fee.due || !fee.payBy
            ? "Your monthly fee is due"
            : fee.state === "overdue"
              ? `Your fee was due by ${feeDate(fee.payBy)}`
              : fee.state === "due"
                ? `Pay your fee by ${feeDate(fee.payBy)}`
                : `${fee.paidUntil ? "Next" : "First"} fee due ${feeDate(fee.due)}`,
          action: "Pay",
          onAction: () => setTab("pay"),
        }
      : needsTomorrowTimes && !noRideToday
        ? {
            tone: "gold",
            icon: "calendar",
            text: `Pick tomorrow’s times by ${formatClock(daysOff.cutoffs.pickup_cutoff)}`,
            action: "My week",
            onAction: () => setTab("week"),
          }
        : null;

  const rateLeg =
    ratingsReady && onRuns
      ? // The database takes ratings for a day the rider didn't miss.
        rideOn("morning")?.status === "missed" ||
        rideOn("morning")?.status === "told"
        ? null
        : rateableRide(runRides, runDay.events, rated)
      : ratingsReady && assignment
      ? rateableLeg({
          events,
          now,
          attendance: assignment.attendance_status ?? null,
          rated,
        })
      : null;
  // "Mon, 14 Dec"
  const datePill = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const title = {
    home: joining ? `Welcome, ${profile.full_name.split(" ")[0] || "there"}` : `Good ${now < "12:00" ? "morning" : now < "17:00" ? "afternoon" : "evening"}, ${profile.full_name.split(" ")[0] || "there"}`,
    week: "My Week",
    pay: "Fee & Receipts",
    me: "Rider Profile",
  }[tab];
  const nextHoliday = holidays.find((holiday) => holiday.date > today);
  const score = strikes ? monthScore(strikes, today) : null;

  /* ---------------------------------------------------------------- view */

  return (
    <div className="st-app min-h-screen">
      <Toast toast={toast} onClose={closeToast} />

      {demo && (
        <div
          role="status"
          className="border-b border-yellow-400/20 bg-yellow-400/[0.08] px-4 py-2.5 text-center text-sm text-yellow-100"
        >
          You&apos;re viewing a demo with sample data. Nothing here is saved.{" "}
          <Link
            href="/auth/signup"
            className="font-semibold underline underline-offset-4 hover:text-white"
          >
            Create your account
          </Link>
        </div>
      )}

      <div className="mx-auto flex w-full max-w-6xl">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-[var(--st-line)] px-4 py-6 lg:flex">
          <div className="mb-6 px-2">
            <Logo size={42} subtitle="Student" />
          </div>
          <nav aria-label="Sections" className="grid gap-1">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-current={tab === item.key ? "page" : undefined}
                className={`st-press flex min-h-12 items-center gap-3 rounded-xl px-4 text-[15px] font-semibold ${tab === item.key ? "bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]" : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"}`}
              >
                <Icon name={item.icon} size={20} />
                {item.label}
                {item.key === "pay" && owes && !liveReceipt && (
                  <span
                    className="ml-auto h-2 w-2 rounded-full bg-red-400"
                    aria-hidden="true"
                  />
                )}
              </button>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-40 bg-[rgba(6,8,12,0.88)] backdrop-blur-xl">
            <div className="flex items-center gap-2 px-4 py-3 sm:px-6 lg:py-5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="shrink-0 lg:hidden">
                  <Emblem width={38} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium leading-tight text-[var(--st-gold)]">
                    <span className="lg:hidden">Eagles Elite</span>
                    <span className="hidden lg:inline">
                      {route?.name ?? profile.institution ?? "Eagles Elite"}
                    </span>
                  </p>
                  <h1 className="line-clamp-2 text-[15px] font-semibold leading-tight tracking-[-0.01em] min-[440px]:text-[17px] sm:text-xl lg:text-[26px] lg:font-bold lg:tracking-tight">
                    {title}
                  </h1>
                </div>
              </div>
              {/* The score stays in Home's record card; the top bar flags it only once it's low. */}
              {score !== null && score < WARN_BELOW ? (
                <button
                  type="button"
                  onClick={() => {
                    setTab("home");
                    setRecordFocus(true);
                  }}
                  aria-label={`My score: ${score} out of 100`}
                  className="st-press flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-red-300/25 bg-[var(--st-bad-soft)] px-3.5 text-sm font-bold text-[var(--st-bad-text)]"
                >
                  <Icon name="flag" size={16} />
                  <span aria-hidden="true">{score}</span>
                </button>
              ) : (
                <p className="flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[var(--st-line)] bg-[var(--st-card)] px-3 text-[13px] font-medium text-zinc-200">
                  <Icon name="calendar" size={15} className="hidden text-zinc-400 min-[440px]:block" />
                  <time dateTime={today}>{datePill}</time>
                </p>
              )}
              <button
                type="button"
                onClick={openNews}
                aria-label={
                  unread ? `Announcements, ${unread} new` : "Announcements"
                }
                className="st-press relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--st-line)] bg-[var(--st-card)] text-zinc-200"
              >
                <Icon name="bell" size={19} />
                {unread > 0 && (
                  <span className="absolute right-0 top-0 h-3 w-3 rounded-full bg-[var(--st-gold)] ring-2 ring-[var(--st-bg)]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab("me")}
                aria-label="My profile"
                className="st-press hidden h-11 w-11 shrink-0 place-items-center rounded-full border border-yellow-300/40 bg-[var(--st-gold-soft)] text-sm font-bold text-[var(--st-gold-text)] lg:grid"
              >
                {initials(profile.full_name)}
              </button>
            </div>
            <ConnectionBanner app="student" online={online} className="mx-4 mb-3 sm:mx-6" />
          </header>

          <main
            key={tab}
            className="px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-2 sm:px-6 lg:pb-10 lg:pt-3"
          >
            {joining && tab === "home" && (
              <JoinHome
                supabase={supabase}
                profile={profile}
                routeName={route?.name ?? null}
                onStatus={joinStatus}
                onOpen={() => window.location.reload()}
                say={say}
              />
            )}
            {joining && tab === "week" && (
              <LockedCard
                title="My week opens with your seat"
                text="Once the office says yes, you pick your pickup and return times here."
                onHome={() => setTab("home")}
              />
            )}
            {!joining && tab === "home" && (
              <HomeTab
                banner={banner}
                ride={ride}
                campus={profile.institution ?? null}
                live={live}
                van={vanLive}
                tripNote={tripNote}
                onConfirmSeat={() => void confirmSeat()}
                confirming={confirming}
                tomorrow={tomorrowInfo}
                onToggleTomorrow={() => void toggleTomorrow()}
                onChangeTime={() => {
                  setTab("week");
                  setChangeOpen(true);
                }}
                canChangeTime={Boolean(profile.route_id)}
                rating={
                  rateLeg
                    ? {
                        leg: rateLeg,
                        onSubmit: (stars, issues, note) =>
                          rate(rateLeg, stars, issues, note),
                      }
                    : null
                }
                slots={
                  group && slots.length > 0 ? (
                    <DepartureSlots
                      group={group}
                      slots={slots}
                      selectedId={slotId}
                      onSelect={setSlotId}
                      mine={mySlot}
                      closed={now >= "10:00"}
                      saving={savingSlot}
                      onSave={() => void saveSlot()}
                    />
                  ) : null
                }
                onCantMakeIt={
                  canCancelToday || tomorrowInfo.skip?.locked
                    ? () => setCantOpen(true)
                    : null
                }
                canCancelToday={canCancelToday}
                cutoffLabel={formatClock(daysOff.cutoff)}
                onPlanDays={() => setTab("week")}
                waitMinutes={daysOff.waitMinutes}
                belowTrip={
                  <>
                  {!profile.gender && (
                    <GenderCard
                      supabase={supabase}
                      demo={demo}
                      studentId={profile.id}
                      onSaved={(gender) => setProfile({ ...profile, gender })}
                      say={say}
                    />
                  )}
                  <AgreementCard
                    supabase={supabase}
                    demo={demo}
                    studentId={profile.id}
                    settings={{
                      waitMinutes: daysOff.waitMinutes,
                      cutoff: formatClock(daysOff.cutoff),
                      graceDays: daysOff.feeGraceDays,
                    }}
                    say={say}
                  />
                  </>
                }
                side={
                  <>
                    {ride && (
                      <DriverCard
                        key={runRide?.trip?.id ?? "day"}
                        supabase={supabase}
                        demo={demo}
                        date={today}
                        tripId={runRide ? (runRide.trip?.id ?? null) : undefined}
                      />
                    )}
                    <SafetyCard supabase={supabase} demo={demo} say={say} />
                  </>
                }
                record={
                  // Nothing to show before a rider has a route (unless points were lost).
                  profile.route_id || strikes?.length ? (
                    <RecordCard
                      supabase={supabase}
                      demo={demo}
                      studentId={profile.id}
                      waitMinutes={daysOff.waitMinutes}
                      focus={recordFocus}
                      onFocused={recordShown}
                      say={say}
                    />
                  ) : null
                }
                nextHoliday={
                  nextHoliday
                    ? {
                        date: formatDate(nextHoliday.date),
                        reason: nextHoliday.reason,
                      }
                    : null
                }
              />
            )}
            {!joining && tab === "week" && (
              <WeekTab
                supabase={supabase}
                demo={demo}
                studentId={profile.id}
                campus={profile.institution ?? null}
                thisWeek={thisWeek}
                nextWeek={nextWeek}
                onThisWeek={setThisWeek}
                onNextWeek={setNextWeek}
                pickupPoints={pickupPoints}
                timeOptions={timeOptions}
                runs={{ runs, campusId: profile.route_id ?? null }}
                daysOff={daysOff}
                holidays={holidays}
                classDays={classDays}
                onClassDays={saveClassDays}
                changeOpen={changeOpen}
                setChangeOpen={setChangeOpen}
                addDate={addDate}
                onAddShown={clearAddDate}
                extra={
                  profile.route_id && profile.status === "active" ? (
                    <ExtraRidesCard
                      supabase={supabase}
                      demo={demo}
                      studentId={profile.id}
                      today={today}
                      holidays={holidays}
                      say={say}
                    />
                  ) : null
                }
                say={say}
              />
            )}
            {tab === "pay" && (
              <PayTab
                supabase={supabase}
                demo={demo}
                studentId={profile.id}
                today={today}
                student={profile}
                joining={joining}
                pausedForFee={Boolean(feePause)}
                joinedOn={joinedOn(profile)}
                onAc={saveAc}
                monthlyFee={route?.price != null ? monthlyFeeFor(Number(route.price), Boolean(profile.wants_ac)) : null}
                reference={profile.payment_reference ?? null}
                settings={paymentSettings}
                receipts={receipts}
                receiptsReady={receiptsReady}
                payments={payments}
                graceDays={daysOff.feeGraceDays}
                cleanMonth={
                  // Only a money reward belongs on Pay; the score is on Home.
                  score === null || !daysOff.cleanDiscount
                    ? null
                    : {
                        score,
                        discount: daysOff.cleanDiscount,
                      }
                }
                onReceipt={(receipt) =>
                  setReceipts((list) => [receipt, ...list])
                }
                say={say}
              />
            )}
            {tab === "me" && (
              <MeTab
                supabase={supabase}
                demo={demo}
                profile={profile}
                routeName={route?.name ?? null}
                reference={profile.payment_reference ?? null}
                stopName={
                  (todayRow ?? nextWeek[0] ?? thisWeek[0])?.pickup_points
                    ?.name ?? null
                }
                onLogout={() => void logout()}
                say={say}
              />
            )}
          </main>
          {cantOpen && (
            <CantMakeItSheet
              supabase={supabase}
              demo={demo}
              cutoff={daysOff.cutoff}
              hasRideToday={canCancelToday}
              onClose={() => setCantOpen(false)}
              onDone={(date, free) => {
                setCantOpen(false);
                if (date === today && assignment)
                  setAssignment({ ...assignment, attendance_status: "absent" });
                if (onRuns) void runDay.reload();
                say(
                  "warn",
                  `${date === today ? "Today" : "Tomorrow"}: not riding. ${free ? "Free emergency cancel used." : "5 points off your score."}`,
                );
              }}
            />
          )}
        </div>
      </div>

      {/* Phone tab bar */}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--st-line)] bg-[rgba(10,13,18,0.94)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 px-4">
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-current={active ? "page" : undefined}
                className={`st-press relative flex min-h-[62px] flex-col items-center justify-center gap-1 text-[12px] font-medium ${active ? "st-tab-on text-[var(--st-gold)]" : "text-[var(--st-muted)]"}`}
              >
                <Icon name={item.icon} size={23} />
                {item.label}
                {item.key === "pay" && owes && !liveReceipt && (
                  <span
                    className="absolute right-[calc(50%-1.15rem)] top-2.5 h-2 w-2 rounded-full bg-red-400"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {newsOpen && (
        <Sheet title="Announcements" onClose={() => setNewsOpen(false)}>
          {notifications.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--st-muted)]">
              No announcements yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--st-line)]">
              {notifications.map((note) => (
                <li key={note.id} className="py-3.5">
                  <p className="flex items-start justify-between gap-3 text-[15px] font-semibold">
                    <span>{note.title}</span>
                    {isAfter(note.created_at, seenBeforeOpen) && (
                      <span className="mt-0.5 shrink-0 rounded-full bg-[var(--st-gold-soft)] px-2 py-0.5 text-[11px] font-semibold text-yellow-200">
                        New
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-zinc-300">
                    {note.message}
                  </p>
                  <p className="mt-1.5 text-xs text-[var(--st-muted)]">
                    {formatDate(note.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}
    </div>
  );
}
