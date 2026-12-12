/**
 * The admin's morning checklist: the things worth a look before the first
 * van leaves. Pure, so it can be unit tested; the caller passes "now".
 */

export type ChecklistInput = {
  today: string;
  holidayToday: string | null;
  students: { id: string; status?: string | null; route_id: string | null }[];
  todayTrips: { student_id: string; coaster_id: string | null; seat_confirmed: boolean; driver_id?: string | null }[];
  coasters: { id: string; coaster_number: string; seat_capacity?: number | null; maintenance_status?: string | null; default_route_id?: string | null }[];
  /** Routes, to flag ones with riders but no vehicle. Optional for older callers. */
  routes?: { id: string; name: string }[];
  drivers: { id: string; full_name: string; active: boolean; usual_vehicle_id?: string | null }[];
  applications: { id: string; applied_at?: string | null }[];
  problems: { id: string; resolved_at: string | null }[];
  failedChecks: number;
  nowMs: number;
};

export type ChecklistItem = {
  key: string;
  label: string;
  count: number;
  tone: 'urgent' | 'warn';
  tab: string;
  detail?: string;
};

/**
 * True while vans are usually on the road (Pakistan time): the morning run,
 * 6:00–10:00, and the returns, 12:00–18:00. Admin Today puts the live vans
 * and drivers' reports first then.
 */
export function vansLikelyRunning(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hourCycle: 'h23' }).format(now));
  return (hour >= 6 && hour < 10) || (hour >= 12 && hour < 18);
}

export function buildChecklist(input: ChecklistInput): ChecklistItem[] {
  const onTrip = new Set(input.todayTrips.map((trip) => trip.student_id));
  const items: ChecklistItem[] = [];
  const add = (item: ChecklistItem) => item.count > 0 && items.push(item);

  const openProblems = input.problems.filter((problem) => !problem.resolved_at).length;
  add({ key: 'problems', label: 'Problems reported by drivers today', count: openProblems, tone: 'urgent', tab: 'overview' });
  add({ key: 'checks', label: 'Vehicle checks with a problem today', count: input.failedChecks, tone: 'urgent', tab: 'vehicles' });

  // Riders booked on a van nobody is driving: someone will be left at the stop.
  const noDriver = input.todayTrips.filter((trip) => trip.driver_id === null);
  const vansWithout = new Set(noDriver.map((trip) => trip.coaster_id ?? 'none'));
  add({
    key: 'no-driver',
    label: 'Trips today with no driver',
    count: noDriver.length,
    tone: 'urgent',
    tab: 'assignments',
    detail: [...vansWithout]
      .map((id) => (id === 'none' ? 'no van yet' : input.coasters.find((coaster) => coaster.id === id)?.coaster_number ?? 'a van'))
      .join(', '),
  });

  const seatsBy = new Map<string, number>();
  for (const trip of input.todayTrips) if (trip.coaster_id) seatsBy.set(trip.coaster_id, (seatsBy.get(trip.coaster_id) ?? 0) + 1);
  const overfull = input.coasters.filter((coaster) => (seatsBy.get(coaster.id) ?? 0) > (coaster.seat_capacity ?? Infinity));
  add({
    key: 'overfull',
    label: 'Vehicles with more riders than seats today',
    count: overfull.length,
    tone: 'urgent',
    tab: 'assignments',
    detail: overfull.map((coaster) => `${coaster.coaster_number} (${seatsBy.get(coaster.id)}/${coaster.seat_capacity})`).join(', '),
  });

  if (!input.holidayToday) {
    const noTrip = input.students.filter((student) => student.status === 'active' && student.route_id && !onTrip.has(student.id)).length;
    add({ key: 'no-trip', label: 'Active students with no trip today', count: noTrip, tone: 'warn', tab: 'assignments' });
    add({
      key: 'unconfirmed',
      label: 'Trips today with the seat not confirmed',
      count: input.todayTrips.filter((trip) => !trip.seat_confirmed).length,
      tone: 'warn',
      tab: 'assignments',
    });
  }

  const inShop = input.coasters.filter((coaster) => coaster.maintenance_status === 'maintenance');
  add({ key: 'maintenance', label: 'Vehicles in maintenance', count: inShop.length, tone: 'warn', tab: 'vehicles', detail: inShop.map((c) => c.coaster_number).join(', ') });

  const parked = input.drivers.filter((driver) => driver.active && !driver.usual_vehicle_id);
  add({ key: 'drivers', label: 'Active drivers without a usual vehicle', count: parked.length, tone: 'warn', tab: 'drivers', detail: parked.map((d) => d.full_name).join(', ') });

  // Applications aren't listed here: "Needs you" already counts them, once.

  // Routes with active riders and no working vehicle, today or by default.
  const inService = (coaster: ChecklistInput['coasters'][number]) => coaster.maintenance_status !== 'maintenance' && coaster.maintenance_status !== 'retired';
  const tripVan = new Map(input.todayTrips.filter((trip) => trip.coaster_id).map((trip) => [trip.student_id, trip.coaster_id]));
  const bare = (input.routes ?? []).filter((route) => {
    const riders = input.students.filter((student) => student.status === 'active' && student.route_id === route.id);
    if (!riders.length) return false;
    if (riders.some((student) => tripVan.has(student.id))) return false;
    return !input.coasters.some((coaster) => coaster.default_route_id === route.id && inService(coaster));
  });
  add({ key: 'no-vehicle', label: 'Routes with riders but no vehicle', count: bare.length, tone: 'urgent', tab: 'vehicles', detail: bare.map((route) => route.name).join(', ') });

  // Urgent first, so the worst problem is always at the top.
  items.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'urgent' ? -1 : 1));

  return items;
}
