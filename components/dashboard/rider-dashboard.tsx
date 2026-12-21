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
  type FeeLine,
  type TodayRide,
  type Tomorrow,
} from "@/components/student/home-tab";
import BookTab, { type BookIntent } from "@/components/student/book-tab";
import { rideQuery, toRides, useBookings } from "@/components/student/use-bookings";
import { joinedOn } from "@/lib/fees";
import PayTab, { type FeePaid, type FeeReceipt } from "@/components/student/pay-tab";
import JoinHome, { LockedCard } from "@/components/student/join-home";
import PassportPhotoCard from "@/components/student/passport-photo-card";
import MeTab from "@/components/student/me-tab";
import RecordCard from "@/components/student/record-card";
import DepartureSlots from "@/components/student/departure-slots";
import { CantMakeItSheet } from "@/components/student/punctuality";
import MissedVanSheet from "@/components/student/missed-van";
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
  useAgreementNeeded,
} from "@/components/student/safety";
import { ExtraRidesCard } from "@/components/student/extra-rides";
import { getPostLoginPath } from "@/lib/auth/post-login-path";
import {
  addDays,
  getPakistanDate,
  getPakistanTime,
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
import {
  dayLabel,
  nextWeekText,
  withDates,
  type BookedRide,
  type RideLists,
} from "@/lib/student/bookings";
import { fetchCampusStops } from "@/lib/sectors";
import { shownStop } from "@/lib/stops";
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
  type DailyAssignment,
  type DepartureGroup,
  type DepartureSelection,
  type DepartureSlot,
  type Holiday,
  type Notification,
  type PickupPoint,
  type Profile,
} from "@/lib/dashboard/student";

type Tab = "home" | "book" | "fees" | "me";
type Route = { name: string; price: number | null };

const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: "home", label: "Home", icon: "home" },
  { key: "book", label: "Book", icon: "calendar" },
  { key: "fees", label: "Fees", icon: "wallet" },
  { key: "me", label: "Me", icon: "user" },
];

/** Last known route and departure group, per rider, to start loading early. */
const ROUTE_KEY = "ee-rider-route-";
const SEEN_KEY = "ee-announcements-seen";
const THEME_KEY = "ee-student-theme";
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
  const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const rides = withDates([-7, 0, 7, 14].flatMap((days) => weekdays.map(
    (day) => ({
      id: `demo-${days}-${day}`,
      week_start: addDays(weekStartOf(today), days),
      day_of_week: day,
      arrival_time: "07:15",
      // The 3:30 return doesn't run on Fridays.
      departure_time: day === "Friday" ? "14:20" : "15:30",
      change_count: 0,
      last_changed_at: now,
      pickup_point_id: "demo-pick-1",
      pickup_points: { name: "G-11 Markaz, metro stop" },
    }),
  )));
  const todayRow = rides.find((ride) => ride.date === today);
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
    rides,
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
      // Next week's Wednesday: always in view, never an empty Saturday the demo can add.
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
  const [today, setToday] = useState(() => getPakistanDate());
  const [now, setNow] = useState(() => getPakistanTime());
  useEffect(() => {
    const tick = () => {
      setToday(getPakistanDate());
      setNow(getPakistanTime());
    };
    const timer = window.setInterval(() => {
      if (!document.hidden) tick();
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const [tab, setTab] = useState<Tab>("home");
  const [studentTheme, setStudentTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === "light") window.setTimeout(() => setStudentTheme("light"), 0);
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggleTheme = () => {
    const next = studentTheme === "light" ? "dark" : "light";
    setStudentTheme(next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage unavailable */
    }
  };
  // Each section opens at its top. A layout effect, so a card that scrolls
  // itself into view (a day under Book, My record) still wins.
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
  /** Every booked day, from four weeks back. */
  const [rides, setRides] = useState<BookedRide[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [payments, setPayments] = useState<FeePaid[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [inbox, setInbox] = useState<{ id: string; kind: string; title: string; body: string; url: string | null; urgent: boolean; read_at: string | null; created_at: string }[]>([]);
  const [newsTab, setNewsTab] = useState<"personal" | "announcements">("announcements");
  const [newInboxIds, setNewInboxIds] = useState<Set<string>>(() => new Set());
  const [holidays, setHolidays] = useState<Holiday[]>([]);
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
  // The top bar's score button opens Me at "My record".
  const [recordFocus, setRecordFocus] = useState(false);
  const recordShown = useCallback(() => setRecordFocus(false), []);
  // What Home (or a reminder) asked Book to open: the steps, or one date (cleared once shown).
  const [bookIntent, setBookIntent] = useState<BookIntent | null>(null);
  const clearIntent = useCallback(() => setBookIntent(null), []);
  /** Days missed since the last ride, for "Still riding?". */
  const [missed, setMissed] = useState<string[]>([]);
  const [answering, setAnswering] = useState(false);
  const [cantOpen, setCantOpen] = useState(false);
  const [missedOpen, setMissedOpen] = useState(false);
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
  const bookings = useBookings({
    supabase,
    demo,
    profile,
    rides,
    onRides: setRides,
    daysOff,
    holidays,
    pickupPoints,
  });
  const agreement = useAgreementNeeded(supabase, demo, profile?.status === "active" ? profile.id : null);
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
        setRides(sample.rides);
        setPickupPoints(sample.pickupPoints);
        setPayments(sample.payments);
        setNotifications(sample.notifications);
        setHolidays(sample.holidays);
        setTimeOptions(demoTimeOptions());
        setEvents(sample.events);
        setStrikes([]);
        const demoWanted = new URLSearchParams(window.location.search).get("tab");
        if (demoWanted === "book" || demoWanted === "fees" || demoWanted === "me") setTab(demoWanted);
        else if (demoWanted === "pay") setTab("fees");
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
          fetchCampusStops<PickupPoint>(supabase, routeId),
        ]);
      // The time lists from before runs: only for riders the runs don't cover.
      const legacyBits = (groupId: string | null, onlyTimes: boolean) =>
        Promise.all([
          groupId && !onlyTimes
            ? supabase
                .from("departure_slots")
                .select("*")
                .eq("group_id", groupId)
                .eq("slot_date", today)
                .order("slot_number")
            : Promise.resolve({ data: null }),
          groupId && !onlyTimes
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
        ridesRes,
        paymentsRes,
        newsRes,
        holidaysRes,
        receiptsRes,
        ratingsRes,
        settings,
        strikesRes,
        readsRes,
        firstTimetable,
        inboxRes,
      ] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", uid).single(),
        supabase
          .from("daily_assignments")
          .select("*, coasters(coaster_number)")
          .eq("student_id", uid)
          .eq("assignment_date", today)
          .maybeSingle(),
        rideQuery(supabase, uid, today),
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
          .limit(100),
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
        // Only the runs to their campus: the sector board can make hundreds.
        fetchRuns(supabase, guessed?.route),
        // Personal inbox & reminder messages (ignored quietly before migration 20261226000000).
        supabase
          .from("inbox_messages")
          .select("id, kind, title, body, url, urgent, read_at, created_at")
          .eq("user_id", uid)
          .lte("send_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(30),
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
      const booked = toRides(ridesRes.data);
      setRides(booked);
      if (paymentsRes.data) setPayments(paymentsRes.data as FeePaid[]);
      if (newsRes.data) setNotifications(newsRes.data as Notification[]);
      if (!inboxRes.error && inboxRes.data) {
        setInbox(
          inboxRes.data as {
            id: string;
            kind: string;
            title: string;
            body: string;
            url: string | null;
            urgent: boolean;
            read_at: string | null;
            created_at: string;
          }[],
        );
      }
      const savedSeen = readsRes.error ? null : readsRes.data?.seen_at;
      if (savedSeen) setSeenAt((local) => latestSeen(local, savedSeen));
      if (holidaysRes.data) setHolidays(holidaysRes.data as Holiday[]);
      if (receiptsRes.error)
        setReceiptsReady(!missing(receiptsRes.error.message));
      else setReceipts((receiptsRes.data ?? []) as FeeReceipt[]);
      if (ratingsRes.error) setRatingsReady(false);
      else setRated((ratingsRes.data ?? []).map((row) => row.leg as TripLeg));
      setPaymentSettings(settings);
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
      const timetable = guessed?.route && guessed.route !== fresh.route ? await fetchRuns(supabase, fresh.route) : firstTimetable;
      setRuns(timetable.runs);
      const stops = [me?.pickup_point_id, ...booked.map((ride) => ride.pickup_point_id)];
      const covers = (days?: string[]) => runsCoverRider(timetable.runs, me?.route_id ?? null, stops, days);
      // Runs on weekdays but not Saturdays: only the list of times is still needed.
      const covered = covers();
      const everyDay = covered && covers(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
      const [[routeRes, groupRes, pickupsRes], [slotsRes, selectionRes, options]] = await Promise.all([
        guess && guessed?.route === fresh.route && guessed?.group === fresh.group
          ? guess
          : routeBits(fresh.route, fresh.group),
        everyDay
          ? Promise.resolve([{ data: null }, { data: null }, { arrival: [] as TimeOption[], departure: [] as TimeOption[] }] as [{ data: null }, { data: null }, { arrival: TimeOption[]; departure: TimeOption[] }])
          : legacyBits(groupId, covered),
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
      // A reminder or a link can open a section: /dashboard?tab=book.
      const wanted = new URLSearchParams(window.location.search).get("tab");
      if (wanted === "book" || wanted === "fees" || wanted === "me" || wanted === "pay") {
        const nextTab: Tab = wanted === "pay" ? "fees" : wanted;
        setTab(nextTab);
        if (nextTab === "book" && !booked.some((ride) => ride.date > today)) setBookIntent({ kind: "book" });
        window.history.replaceState(null, "", window.location.pathname);
      }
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

  // "Still riding?": missing until migration 20261222000000, then nobody is asked.
  const riderId = demo || profile?.status !== "active" ? null : (profile?.id ?? null);
  useEffect(() => {
    if (!riderId) return;
    void supabase.rpc("my_missed_rides").then(({ data, error }) => {
      const days = (data as { missed?: string[] } | null)?.missed;
      if (!error && Array.isArray(days)) setMissed(days);
    });
  }, [riderId, supabase]);

  const answerRiding = async (riding: boolean) => {
    setAnswering(true);
    const { error } = await supabase.rpc("answer_still_riding", { p_riding: riding });
    setAnswering(false);
    if (error) return say("error", "Could not save. Please try again.");
    setMissed([]);
    if (!riding) await bookings.reload();
    say(riding ? "ok" : "warn", riding ? "Great, your rides stay booked." : "Your booked rides are taken away. Book again any time.");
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

  const markPersonalRead = (ids: string[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    const readIso = new Date().toISOString();
    setInbox((list) => list.map((item) => (idSet.has(item.id) && !item.read_at ? { ...item, read_at: readIso } : item)));
    if (!demo && profile) {
      void supabase.rpc("mark_inbox_read", { p_ids: ids }).then(() => undefined);
    }
  };

  const markAnnouncementsRead = () => {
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

  const openNews = () => {
    const unreadIds = new Set(inbox.filter((item) => !item.read_at).map((item) => item.id));
    const unreadNewsCount = countUnread(notifications, seenAt);
    const startTab: "personal" | "announcements" =
      unreadIds.size > 0
        ? "personal"
        : unreadNewsCount > 0
          ? "announcements"
          : inbox.length > 0
            ? "personal"
            : "announcements";
    setNewInboxIds(unreadIds);
    setSeenBeforeOpen(seenAt);
    setNewsTab(startTab);
    setNewsOpen(true);
    // Only mark the tab the user actually opens as read.
    if (startTab === "personal" && unreadIds.size > 0) {
      markPersonalRead([...unreadIds]);
    } else if (startTab === "announcements" && unreadNewsCount > 0) {
      markAnnouncementsRead();
    }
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
      rides.find((item) => item.date === today)?.pickup_point_id ?? null,
    active: vanMoving,
  });

  if (loading || !profile)
    return <BrandLoader label="Loading your daily dashboard" preview="boarding-pass" />;

  /* ---------------------------------------------------------------- derived */

  const scheduleFor = (date: string) => rides.find((item) => item.date === date) ?? null;
  const todayRow = scheduleFor(today);
  const tomorrow = addDays(today, 1);
  const tomorrowRow = scheduleFor(tomorrow);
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
  const unreadInbox = inbox.filter((item) => !item.read_at).length;
  const unread = countUnread(notifications, seenAt) + unreadInbox;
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
  // Past their own gate time and not marked on board: the van may have gone.
  const missedVan = Boolean(
    runRide?.leg === "evening" && runRide.trip && runRide.time &&
      (runRide.status === "missed" || (runRide.status === "booked" && now > runRide.time.slice(0, 5))),
  );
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

  const closedToday = bookings.closedOn(today);
  // Tomorrow has no ride yet and picking times for it is still open.
  const canPlanTomorrow =
    Boolean(profile.route_id) &&
    !tomorrowRow &&
    weekdayOf(tomorrow) !== "Sunday" &&
    !bookings.closedOn(tomorrow) &&
    !daysOff.pausedOn(tomorrow) &&
    !daysOff.skips.has(tomorrow) &&
    pickupOpen(tomorrow, `${today} ${now}`, daysOff.cutoffs);
  const openTomorrow = () => {
    setBookIntent({ kind: "day", date: tomorrow });
    setTab("book");
  };
  /** Straight into the three steps; before the database update, just the calendar. */
  const openBooking = () => {
    if (bookings.ready !== false) setBookIntent({ kind: "book" });
    setTab("book");
  };
  const lastRide = rides.findLast((item) => item.date >= today)?.date ?? null;
  const nothingBooked = !lastRide && Boolean(profile.route_id);
  const bookAction = { label: "Set my timetable", onClick: openBooking, primary: true };
  const tripNote = ride
    ? null
    : !profile.route_id
      ? {
          title: "Your route isn’t set yet",
          text: "The office assigns your route after checking your stop. Message us if it’s taking long.",
          action: { label: "Message the office", onClick: () => setTab("me") },
        }
      : closedToday
        ? { title: "No service today", text: closedToday }
        : pauseToday?.office_hold === "start"
          ? {
              title: `Your rides start on ${feeDate(addDays(pauseToday.end_date, 1))}`,
              text: nothingBooked ? "Set your timetable now, so your seat is ready for the first day." : "Your timetable is set. Your van shows here on the day.",
              ...(nothingBooked ? { action: bookAction } : {}),
            }
        : pauseToday?.office_hold === "fee"
          ? {
              title: "Your rides are paused",
              text: "Your fee isn’t paid yet. Rides start again once it is.",
              tone: "paused" as const,
              icon: "wallet" as const,
              action: { label: "Submit fee", onClick: () => setTab("fees") },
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
              action: { label: "Manage pause", onClick: () => setTab("book") },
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
            : nothingBooked
              ? {
                  title: "Set your timetable",
                  text: "Choose your times once, for a week, a month or the whole semester.",
                  action: bookAction,
                }
              : {
                  title: "No ride today",
                  text: isSunday ? "Enjoy your Sunday." : "You have no ride booked for today.",
                };

  const tomorrowClosed = bookings.closedOn(tomorrow);
  const tomorrowPaused = daysOff.pausedOn(tomorrow);
  const tomorrowSkipped = daysOff.skips.has(tomorrow);
  const tomorrowInfo: Tomorrow = {
    onPlan: canPlanTomorrow ? openTomorrow : undefined,
    when: `${weekdayOf(tomorrow).slice(0, 3)}${tomorrowRow && !tomorrowClosed && !tomorrowPaused ? ` ${formatTime(tomorrowRow.arrival_time)}` : ""}`,
    text: tomorrowClosed
      ? `No service: ${tomorrowClosed}`
      : tomorrowPaused
        ? tomorrowPaused.office_hold === "start"
          ? `Rides start ${feeDate(addDays(tomorrowPaused.end_date, 1))}`
          : "Seat paused"
        : tomorrowRow
          ? null
          : "No ride booked",
    skip:
      tomorrowRow && !tomorrowClosed && !tomorrowPaused && daysOff.skipsReady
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

  // One line about the fee, whatever its state; the details are in Fees.
  const feeLine: FeeLine | null = !profile.route_id
    ? null
    : liveReceipt?.status === "pending"
      ? { tone: "gold", status: "Waiting for approval", text: "The office is checking your payment" }
      : feePause
        ? { tone: "red", status: "Unpaid", text: pauseToday?.office_hold === "fee" ? "Rides paused until your fee is paid" : "Rides pause tomorrow if it isn’t paid" }
        : fee.state === "overdue"
          ? { tone: "red", status: "Unpaid", text: fee.payBy ? `It was due by ${feeDate(fee.payBy)}` : "Your monthly fee is due" }
          : fee.state === "due"
            ? { tone: "gold", status: "Unpaid", text: fee.payBy ? `Pay by ${feeDate(fee.payBy)}` : "Your monthly fee is due" }
            : {
                tone: fee.state === "soon" ? "gold" : "good",
                status: fee.paidUntil || !fee.due ? "Paid" : "Not due yet",
                text: fee.due ? `${fee.paidUntil ? "Next" : "First"} fee ${feeDate(fee.due)}` : "You are all set",
              };

  // Saturday and Sunday: next week's rides, or that none are booked.
  const nextWeekStart = addDays(weekStartOf(today), 7);
  const ridingNextWeek = rides.filter((item) => item.week_start === nextWeekStart && !bookings.closedOn(item.date) && !daysOff.pausedOn(item.date) && !daysOff.skips.has(item.date));
  const openNextWeek = [0, 1, 2, 3, 4].map((day) => addDays(nextWeekStart, day)).filter((date) => !bookings.closedOn(date) && !daysOff.pausedOn(date) && !daysOff.skips.has(date));
  const mondayCloses = `Monday closes at ${formatClock(daysOff.cutoffs.pickup_cutoff)} ${isSunday ? "tonight" : "tomorrow"}.`;
  const weekend: Banner | null =
    !profile.route_id || !["Saturday", "Sunday"].includes(weekdayOf(today)) || nothingBooked
      ? null
      : ridingNextWeek.length
        ? {
            tone: "blue",
            icon: "calendar",
            text: `Next week: ${nextWeekText(ridingNextWeek.map((item) => ({ date: item.date, morning: item.arrival_time })), lastRide, nextWeekStart)}`,
            action: "Change",
            onAction: () => {
              setBookIntent({ kind: "day", date: ridingNextWeek[0].date });
              setTab("book");
            },
          }
        : openNextWeek.length
          ? { tone: "gold", icon: "calendar", text: `No rides booked for next week. ${pickupOpen(nextWeekStart, `${today} ${now}`, daysOff.cutoffs) ? mondayCloses : ""}`.trim(), action: "Book", onAction: openBooking }
          : null;
  const banner: Banner | null = agreement.needed
    ? { tone: "gold", icon: "shield", text: "Please read and accept our ride rules", action: "Open", onAction: () => setTab("me") }
    : weekend;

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
    book: "Book a ride",
    fees: "My fees",
    me: "My profile",
  }[tab];
  const nextHoliday = holidays.find((holiday) => holiday.date > today && holiday.date <= addDays(today, 21));
  const nextBreakDay = Array.from({ length: 14 }, (_, day) => addDays(today, day + 1)).find((date) => bookings.termBreakOn(date));
  const nextOff = nextBreakDay && (!nextHoliday || nextBreakDay < nextHoliday.date) ? { date: formatDate(nextBreakDay), reason: bookings.termBreakOn(nextBreakDay)!.reason } : nextHoliday ? { date: formatDate(nextHoliday.date), reason: nextHoliday.reason } : null;
  const usualRide = scheduleFor(today) ?? rides.find((item) => item.date > today) ?? rides.at(-1) ?? null;
  const defaultStop = rides.findLast((item) => item.pickup_point_id)?.pickup_point_id ?? profile.pickup_point_id ?? pickupPoints.find(shownStop)?.id ?? "";
  const lists: RideLists = { runs, campusId: profile.route_id ?? null, times: timeOptions };
  const score = strikes ? monthScore(strikes, today) : null;

  /* ---------------------------------------------------------------- view */

  return (
    <div className="st-app min-h-screen" data-student-theme={studentTheme}>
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
                {item.key === "fees" && owes && !liveReceipt && (
                  <span
                    className="ml-auto h-2 w-2 rounded-full bg-red-400"
                    aria-hidden="true"
                  />
                )}
                {item.key === "me" && agreement.needed && (
                  <span className="ml-auto h-2 w-2 rounded-full bg-[var(--st-gold)]" aria-hidden="true" />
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
              {/* The score is in Me; the top bar flags it only once it's low. */}
              {score !== null && score < WARN_BELOW ? (
                <button
                  type="button"
                  onClick={() => {
                    setTab("me");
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
                onClick={toggleTheme}
                aria-label={studentTheme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                title={studentTheme === "light" ? "Dark mode" : "Light mode"}
                className="st-press grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--st-line)] bg-[var(--st-card)] text-zinc-200"
              >
                <Icon name={studentTheme === "light" ? "moon" : "sun"} size={18} />
              </button>
              <button
                type="button"
                onClick={openNews}
                aria-label={unread ? `Messages, ${unread} new` : "Messages"}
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
                // Approved: straight to booking.
                onOpen={() => {
                  window.location.search = "tab=book";
                }}
                say={say}
              />
            )}
            {joining && tab === "book" && (
              <LockedCard
                title="Booking opens with your seat"
                text="Once the office says yes, you set your pickup and return times here."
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
                bookedUntil={lastRide && lastRide > tomorrow ? dayLabel(lastRide) : null}
                onBook={nothingBooked ? null : openBooking}
                fee={feeLine}
                onFees={() => setTab("fees")}
                stillRiding={missed.length >= 3 ? { missed: missed.length, busy: answering, onAnswer: (riding) => void answerRiding(riding) } : null}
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
                onMissedVan={missedVan ? () => setMissedOpen(true) : null}
                canCancelToday={canCancelToday}
                cutoffLabel={formatClock(daysOff.cutoff)}
                photoCard={demo ? null : <PassportPhotoCard supabase={supabase} studentId={profile.id} say={say} />}
                waitMinutes={daysOff.waitMinutes}
                safety={<SafetyCard supabase={supabase} demo={demo} say={say} />}
                nextOff={nextOff}
              />
            )}
            {!joining && tab === "book" && (
              profile.route_id ? (
              <BookTab
                supabase={supabase}
                demo={demo}
                studentId={profile.id}
                campus={profile.institution ?? null}
                firstRide={profile.fee_start_date && profile.fee_start_date > today ? profile.fee_start_date : null}
                rides={rides}
                bookings={bookings}
                pickupPoints={pickupPoints}
                lists={lists}
                defaultStop={defaultStop}
                daysOff={daysOff}
                intent={bookIntent}
                onIntent={clearIntent}
                onCantMakeIt={
                  canCancelToday || tomorrowInfo.skip?.locked
                    ? () => setCantOpen(true)
                    : null
                }
                extra={
                  <ExtraRidesCard
                    supabase={supabase}
                    demo={demo}
                    studentId={profile.id}
                    today={today}
                    holidays={holidays}
                    say={say}
                  />
                }
                say={say}
              />
              ) : (
                <LockedCard
                  title="Your route isn’t set yet"
                  text="The office sets your route after checking your stop. Then you can book here."
                  onHome={() => setTab("home")}
                />
              )
            )}
            {tab === "fees" && (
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
                  // Only a money reward belongs in Fees; the score is in Me.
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
                stopName={usualRide?.pickup_points?.name ?? pickupPoints.find((point) => point.id === profile.pickup_point_id)?.name ?? null}
                before={
                  <>
                    {agreement.needed && (
                      <AgreementCard
                        supabase={supabase}
                        studentId={profile.id}
                        settings={{
                          waitMinutes: daysOff.waitMinutes,
                          cutoff: formatClock(daysOff.cutoff),
                          graceDays: daysOff.feeGraceDays,
                        }}
                        onAccepted={agreement.accept}
                        say={say}
                      />
                    )}
                    {!profile.gender && (
                      <GenderCard
                        supabase={supabase}
                        demo={demo}
                        studentId={profile.id}
                        onSaved={(gender) => setProfile({ ...profile, gender })}
                        say={say}
                      />
                    )}
                  </>
                }
                record={
                  // Nothing to show before a rider has a route (unless points were lost).
                  !joining && (profile.route_id || strikes?.length) ? (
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
                driver={
                  ride ? (
                    <DriverCard
                      key={runRide?.trip?.id ?? "day"}
                      supabase={supabase}
                      demo={demo}
                      date={today}
                      tripId={runRide ? (runRide.trip?.id ?? null) : undefined}
                    />
                  ) : null
                }
                onLogout={() => void logout()}
                say={say}
              />
            )}
          </main>
          {missedOpen && (
            <MissedVanSheet
              supabase={supabase}
              vehicle={runRide?.trip?.vehicle ?? null}
              onMoved={() => void runDay.reload()}
              onClose={() => setMissedOpen(false)}
            />
          )}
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
                {item.key === "fees" && owes && !liveReceipt && (
                  <span
                    className="absolute right-[calc(50%-1.15rem)] top-2.5 h-2 w-2 rounded-full bg-red-400"
                    aria-hidden="true"
                  />
                )}
                {item.key === "me" && agreement.needed && (
                  <span className="absolute right-[calc(50%-1.15rem)] top-2.5 h-2 w-2 rounded-full bg-[var(--st-gold)]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {newsOpen && (
        <Sheet title="Messages" onClose={() => setNewsOpen(false)}>
          <div role="tablist" aria-label="Message inbox" className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-[var(--st-line)] bg-[var(--st-bg)] p-1">
            <button
              id="inbox-tab-personal"
              type="button"
              role="tab"
              aria-selected={newsTab === "personal"}
              aria-controls="inbox-panel-personal"
              onClick={() => {
                setNewsTab("personal");
                const remaining = inbox.filter((item) => !item.read_at).map((item) => item.id);
                if (remaining.length > 0) {
                  setNewInboxIds((prev) => new Set([...prev, ...remaining]));
                  markPersonalRead(remaining);
                }
              }}
              className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${newsTab === "personal" ? "bg-[var(--st-raised)] text-white shadow-sm" : "text-[var(--st-muted)]"}`}
            >
              Personal{newInboxIds.size > 0 ? ` (${newInboxIds.size})` : ""}
            </button>
            <button
              id="inbox-tab-announcements"
              type="button"
              role="tab"
              aria-selected={newsTab === "announcements"}
              aria-controls="inbox-panel-announcements"
              onClick={() => {
                setNewsTab("announcements");
                if (countUnread(notifications, seenAt) > 0) {
                  setSeenBeforeOpen(seenAt);
                  markAnnouncementsRead();
                }
              }}
              className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${newsTab === "announcements" ? "bg-[var(--st-raised)] text-white shadow-sm" : "text-[var(--st-muted)]"}`}
            >
              Announcements{countUnread(notifications, seenBeforeOpen) > 0 ? ` (${countUnread(notifications, seenBeforeOpen)})` : ""}
            </button>
          </div>

          {newsTab === "personal" ? (
            <div id="inbox-panel-personal" role="tabpanel" aria-labelledby="inbox-tab-personal">
            {inbox.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--st-muted)]">
                No personal reminders yet.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--st-line)]">
                {inbox.map((item) => {
                  const targetTab: Tab | null =
                    item.url === "/dashboard"
                      ? "home"
                      : item.url === "/dashboard?tab=book"
                        ? "book"
                        : item.url === "/dashboard?tab=fees" || item.url === "/dashboard?tab=pay"
                          ? "fees"
                          : item.url === "/dashboard?tab=me"
                            ? "me"
                            : null;
                  const inner = (
                    <>
                      <p className="flex items-start justify-between gap-3 text-[15px] font-semibold">
                        <span>{item.title}</span>
                        {newInboxIds.has(item.id) && (
                          <span className="mt-0.5 shrink-0 rounded-full bg-[var(--st-gold-soft)] px-2 py-0.5 text-[11px] font-semibold text-yellow-200">
                            New
                          </span>
                        )}
                      </p>
                      <p className="mt-1 text-sm leading-6 text-zinc-300">
                        {item.body}
                      </p>
                      <p className="mt-1.5 flex items-center justify-between text-xs text-[var(--st-muted)]">
                        <span>{formatDate(item.created_at)}</span>
                        {targetTab && <span className="font-medium text-[var(--st-gold-text)]">Open →</span>}
                      </p>
                    </>
                  );
                  return (
                    <li key={item.id} className="py-3.5">
                      {targetTab ? (
                        <button
                          type="button"
                          onClick={() => {
                            setNewsOpen(false);
                            setTab(targetTab);
                            if (targetTab === "book" && !rides.some((ride) => ride.date > today)) {
                              setBookIntent({ kind: "book" });
                            }
                          }}
                          className="block w-full text-left"
                        >
                          {inner}
                        </button>
                      ) : (
                        inner
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            </div>
          ) : (
            <div id="inbox-panel-announcements" role="tabpanel" aria-labelledby="inbox-tab-announcements">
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
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
