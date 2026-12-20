/**
 * Sample people, vans and trips for showing the portal to someone.
 *
 * Everything here is made up. Emails end in @demo.test (an address that can
 * never receive mail), phone numbers are unassigned and WhatsApp is off for
 * every person. Nothing here talks to a database: buildDemoData() only returns
 * rows, so it can be tested. scripts/demo/run.mjs saves and removes them.
 */

export const DEMO_DOMAIN = 'demo.test';

/** The three logins. The password is typed by whoever runs the script. */
export const LOGINS = {
  student: { email: `student@${DEMO_DOMAIN}`, path: '/auth/login' },
  driver: { email: `driver@${DEMO_DOMAIN}`, path: '/driver/login' },
  admin: { email: `admin@${DEMO_DOMAIN}`, path: '/admin/login' },
};

/* ---------- dates (all in Pakistan time) ---------- */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WORKDAYS = DAYS.slice(1, 6);
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
export const addDays = (iso, days) => new Date(utc(iso).getTime() + days * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (iso) => DAYS[utc(iso).getUTCDay()];
export const weekStartOf = (iso) => addDays(iso, -((utc(iso).getUTCDay() + 6) % 7));
export const pakistanDate = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(now);
const isWorkday = (iso) => WORKDAYS.includes(weekdayOf(iso));
/** "2026-12-09", "07:10" (Pakistan) → a UTC timestamp, plus some minutes. */
const at = (iso, time, plusMinutes = 0) => new Date(new Date(`${iso}T${time}:00+05:00`).getTime() + plusMinutes * 60_000).toISOString();
/** The same day `back` months earlier. Only used for days 1 to 28. */
const monthsBefore = (iso, back) => `${monthStart(iso, back).slice(0, 8)}${iso.slice(8, 10)}`;
/** A fee day every month has. */
const feeDay = (iso) => (Number(iso.slice(8, 10)) > 28 ? `${iso.slice(0, 8)}28` : iso);
const monthStart = (iso, back = 0) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10);
};
/** Same wording the Accounting page uses: "December 2026". */
const monthName = (iso) => utc(iso).toLocaleString('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/* ---------- fixed ids: rows that don't belong to a person ---------- */

const fixedId = (kind, n) => `de300000-0000-4000-8${String(kind).padStart(3, '0')}-${String(n).padStart(12, '0')}`;
const KIND = { group: 1, coaster: 2, stop: 3, time: 4, notification: 5, expense: 6, run: 7, trip: 8 };
export const GROUP_ID = fixedId(KIND.group, 1);
const COUNT = { group: 1, coaster: 3, stop: 20, time: 9, notification: 2, expense: 14, run: 8, trip: 8 };
export const fixedIds = (kind) => Array.from({ length: COUNT[kind] }, (_, i) => fixedId(KIND[kind], i + 1));

/* ---------- places ---------- */

// The portal's own list of pickup areas. Once a route has stops, sign-up
// offers only those, so every area is here and real applicants lose nothing.
// Positions are approximate and only there to draw the map.
const STOPS = [
  ['GT Road / Taxila', 33.743, 72.818],
  ['B-17 MultiGardens', 33.693, 72.826],
  ['D-17 Society', 33.66, 72.856],
  ['G-13', 33.648, 72.965],
  ['G-11', 33.669, 72.998],
  ['F-11', 33.684, 72.988],
  ['F-10', 33.693, 73.013],
  ['I-10', 33.648, 73.037],
  ['I-8', 33.668, 73.075],
  ['Rawalpindi Saddar', 33.596, 73.054],
  ['Hassan Abdal'],
  ['Wah Cantt (Br1–Br3)'],
  ['E-11'],
  ['Gudwal / 26 Area'],
  ['Kohistan Enclave'],
  ['Wah Model Town'],
  ['New City Phase-II'],
  ['E-16 / Tarnol / G-15'],
  ['Bahria Town'],
  ['Rawalpindi Cantt'],
];
const stopId = (name) => fixedIds('stop')[STOPS.findIndex(([stop]) => stop === name)];

// Every time used below must be on this list: the database checks it.
const TIMES = [
  ['arrival', '07:10'], ['arrival', '07:25'], ['arrival', '07:40'], ['arrival', '07:50'], ['arrival', '08:40'],
  ['departure', '13:30'], ['departure', '14:30'], ['departure', '16:30'], ['departure', '17:30'],
];

/* ---------- people ---------- */

const VANS = [
  { number: 'EE-12', type: 'coaster', seats: 26, campus: 'air', driver: 'driver' },
  { number: 'EE-07', type: 'hiace', seats: 14, campus: 'nust', driver: 'driver2' },
  { number: 'EE-21', type: 'hiace', seats: 14, campus: 'fast', driver: 'driver3' },
];

const CAMPUS = {
  air: { institution: 'Air University', route: /^air university(?!.*south)/i },
  nust: { institution: 'NUST', route: /nust/i },
  fast: { institution: 'FAST-NUCES', route: /fast/i },
};

// The timetable from this week on. Imran (van 0) drives four shifts a day; on
// Morning 2 two campuses share his van. A morning needs a time at every stop, a
// return only at the campus gate.
const RUNS = [
  { key: 'early', name: 'Morning 1', leg: 'morning', van: 0, stops: [['GT Road / Taxila', '07:10'], ['B-17 MultiGardens', '07:25'], ['D-17 Society', '07:40'], ['G-13', '07:50']], campuses: [['air', '08:15']] },
  { key: 'late', name: 'Morning 2', leg: 'morning', van: 0, stops: [['B-17 MultiGardens', '09:20'], ['G-13', '09:40'], ['G-11', '09:50'], ['F-11', '10:00']], campuses: [['nust', '10:15'], ['air', '10:30']] },
  { key: 'nustIn', name: 'NUST morning', leg: 'morning', van: 1, stops: [['Rawalpindi Saddar', '07:10'], ['I-8', '07:25'], ['I-10', '07:40'], ['G-11', '07:50']], campuses: [['nust', '08:15']] },
  { key: 'fastIn', name: 'FAST morning', leg: 'morning', van: 2, stops: [['F-10', '07:25'], ['F-11', '07:35'], ['G-11', '07:45'], ['G-13', '07:55']], campuses: [['fast', '08:15']] },
  { key: 'backEarly', name: 'Return 1', leg: 'evening', van: 0, stops: [['F-11'], ['G-11'], ['G-13'], ['B-17 MultiGardens']], campuses: [['air', '13:30'], ['nust', '13:45']] },
  { key: 'backLate', name: 'Return 2', leg: 'evening', van: 0, stops: [['G-13'], ['D-17 Society'], ['B-17 MultiGardens'], ['GT Road / Taxila']], campuses: [['air', '16:30']] },
  { key: 'nustBack', name: 'NUST return', leg: 'evening', van: 1, stops: [['G-11'], ['I-10'], ['I-8'], ['Rawalpindi Saddar']], campuses: [['nust', '16:30']] },
  { key: 'fastBack', name: 'FAST return', leg: 'evening', van: 2, stops: [['G-13'], ['G-11'], ['F-11'], ['F-10']], campuses: [['fast', '16:30']] },
];
/** The runs a van's riders take, unless they are on the later ones. */
const USUAL_RUNS = [['early', 'backLate'], ['nustIn', 'nustBack'], ['fastIn', 'fastBack']];
const LATE_RUNS = ['late', 'backEarly'];

const DRIVERS = [
  { key: 'driver', email: LOGINS.driver.email, name: 'Imran Ali', phone: '03000000101', since: 2012 },
  { key: 'driver2', email: `driver2@${DEMO_DOMAIN}`, name: 'Sajid Mehmood', phone: '03000000102', since: 2009 },
  { key: 'driver3', email: `driver3@${DEMO_DOMAIN}`, name: 'Nadeem Akhtar', phone: '03000000103', since: 2016 },
];

// van = which of VANS they rode until now; paid = this month's fee is in.
const RIDERS = [
  { key: 'student', email: LOGINS.student.email, name: 'Hamza Tariq', van: 0, stop: 'B-17 MultiGardens', morning: '07:25', paid: false },
  { key: 'rider1', name: 'Ayesha Noor', van: 0, stop: 'GT Road / Taxila', morning: '07:10', paid: true },
  { key: 'rider2', name: 'Bilal Hassan', van: 0, stop: 'D-17 Society', morning: '07:40', paid: true },
  { key: 'rider3', name: 'Mahnoor Saeed', van: 0, stop: 'G-13', morning: '07:50', paid: true },
  { key: 'rider4', name: 'Zain Abbas', van: 1, stop: 'Rawalpindi Saddar', morning: '07:10', paid: false },
  { key: 'rider5', name: 'Hira Javed', van: 1, stop: 'I-8', morning: '07:25', paid: true },
  { key: 'rider6', name: 'Talha Yousaf', van: 1, stop: 'I-10', morning: '07:40', paid: true },
  { key: 'rider7', name: 'Sana Iqbal', van: 1, stop: 'G-11', morning: '07:50', paid: true },
  { key: 'rider8', name: 'Danish Rauf', van: 2, stop: 'F-10', morning: '07:25', paid: false },
  { key: 'rider9', name: 'Eman Shahid', van: 2, stop: 'F-11', morning: '07:40', paid: true },
  { key: 'rider10', name: 'Saad Qureshi', van: 2, stop: 'G-11', morning: '07:50', paid: true },
];

// More riders fill the two vans that already ran today; the demo driver's first
// run stays at four riders, so a whole trip can be shown in a minute.
const MORE = [
  'Abdullah Riaz', 'Iqra Nawaz', 'Hassan Mirza', 'Areeba Khalid', 'Usama Butt', 'Maryam Zahid', 'Fahad Rasheed', 'Noor Fatima',
  'Shahzaib Aslam', 'Kinza Waheed',
];
const MORE_STOPS = [
  [['Rawalpindi Saddar', '07:10'], ['I-8', '07:25'], ['I-10', '07:40'], ['G-11', '07:50']],
  [['F-10', '07:25'], ['F-11', '07:40'], ['G-11', '07:50'], ['G-13', '07:50']],
];
MORE.forEach((name, i) => {
  const [stop, morning] = MORE_STOPS[i % 2][Math.floor(i / 2) % 4];
  RIDERS.push({ key: `rider${11 + i}`, name, van: 1 + (i % 2), stop, morning, paid: i % 8 !== 5 });
});

// The later class. Faisal isn't riding today, so his stop has nobody: "do not stop".
const LATE = [
  ['Ahsan Latif', 0, 'B-17 MultiGardens'], ['Rabia Sohail', 1, 'G-13'], ['Waleed Gul', 0, 'G-13'],
  ['Faisal Mehdi', 1, 'G-11'], ['Anum Bashir', 1, 'F-11'], ['Zoya Kamran', 0, 'F-11'],
];
LATE.forEach(([name, van, stop], i) => RIDERS.push({ key: `rider${11 + MORE.length + i}`, name, van, stop, morning: '07:50', paid: i !== 3, runs: LATE_RUNS }));
/** Not riding today, and hasn't confirmed yet: every badge shows on Morning 2. */
const SKIPS_TODAY = 'rider24';
const UNCONFIRMED = ['student', 'rider22'];

/** How many weeks after this one the sample riders are booked. */
const WEEKS_BOOKED = 3;

/** Days this month one rider missed the van: a score under 50 and the last three in a row, so the office sees who to call. */
const LOW_SCORE_DAYS = [-1, -2, -3, -5, -6, -7];

const APPLICANTS = [
  { key: 'applicant1', name: 'Laiba Anwar', campus: 'air', area: 'F-11', hoursAgo: 3, ac: true },
  { key: 'applicant2', name: 'Umer Farooq', campus: 'nust', area: 'Bahria Town', hoursAgo: 26, ac: false },
];

const WOMEN = new Set(['Ayesha', 'Mahnoor', 'Hira', 'Sana', 'Eman', 'Iqra', 'Areeba', 'Maryam', 'Noor', 'Kinza', 'Rabia', 'Anum', 'Zoya', 'Laiba']);
const genderOf = (name) => (WOMEN.has(name.split(' ')[0]) ? 'female' : 'male');
/** Days until each unpaid rider's fee was due: just due, waiting for a check, past the days to pay. */
const UNPAID_SINCE = { student: -1, rider4: -2, rider16: -2 };

const person = (entry) => ({ ...entry, email: entry.email ?? `${entry.key}@${DEMO_DOMAIN}` });

/** Every account the script creates, in a fixed order. */
export const ACCOUNTS = [
  { key: 'admin', email: LOGINS.admin.email, name: 'Demo Admin', kind: 'admin' },
  ...DRIVERS.map((entry) => ({ ...person(entry), kind: 'driver' })),
  ...RIDERS.map((entry) => ({ ...person(entry), kind: 'student' })),
  ...APPLICANTS.map((entry) => ({ ...person(entry), kind: 'applicant' })),
];

/** The live routes the sample vans run on. Throws when one isn't there. */
export function pickRoutes(routes) {
  return Object.fromEntries(
    Object.entries(CAMPUS).map(([key, campus]) => {
      const route = routes.find((row) => campus.route.test(row.name));
      if (!route) throw new Error(`No ${campus.institution} route was found. Add it under Admin › Pricing first.`);
      return [key, route];
    }),
  );
}

export const DEMO_PHOTOS = ['cnic_front', 'cnic_back', 'guardian_front', 'guardian_back'];

/* ---------- rows ---------- */

/**
 * @param {{ now: Date, ids: Record<string, string>, routes: {id: string, name: string, price: number}[] }} input
 *   ids: account key → auth user id.
 * @returns {{ table: string, rows: object[], onConflict?: string }[]} in the order they must be saved.
 */
export function buildDemoData({ now, ids, routes }) {
  const today = pakistanDate(now);
  const week = weekStartOf(today);
  const route = pickRoutes(routes);
  const nowMs = now.getTime();
  const past = (iso) => new Date(iso).getTime() <= nowMs;
  const ago = (hours) => new Date(nowMs - hours * 3_600_000).toISOString();

  const coasterIds = fixedIds('coaster');
  const riders = RIDERS.map((rider, index) => {
    const van = VANS[rider.van];
    // Paid up to a day in the next four weeks, or owing since a few days ago.
    const due = feeDay(addDays(today, rider.paid ? 4 + ((index * 5) % 20) : (UNPAID_SINCE[rider.key] ?? -9)));
    return { ...person(rider), index, due, start: monthsBefore(due, 3), id: ids[rider.key], van, coasterId: coasterIds[rider.van], driverId: ids[van.driver], runs: rider.runs ?? USUAL_RUNS[rider.van], route: route[van.campus], institution: CAMPUS[van.campus].institution };
  });
  const byKey = Object.fromEntries(riders.map((rider) => [rider.key, rider]));
  const driverOf = (key) => DRIVERS.find((driver) => driver.key === key);

  // The last 20 working days, newest last.
  const history = [];
  for (let day = addDays(today, -1); history.length < 20; day = addDays(day, -1)) if (isWorkday(day)) history.unshift(day);

  const pause = { start: addDays(week, 7), end: addDays(week, 9) };

  const groups = [{ id: GROUP_ID, university: 'Air University', department: 'BS Computer Science', description: 'Sample group for demonstrations.', active: false }];

  const coasters = VANS.map((van, i) => ({
    id: coasterIds[i], coaster_number: van.number, vehicle_type: van.type, capacity: van.seats, seat_capacity: van.seats,
    maintenance_status: 'active', default_route_id: route[van.campus].id,
  }));

  const stops = STOPS.map(([name, latitude = null, longitude = null], i) => ({ id: fixedIds('stop')[i], route_id: route.air.id, name, latitude, longitude }));

  const times = TIMES.map(([kind, time], i) => ({ id: fixedIds('time')[i], kind, time_value: `${time}:00`, group_id: GROUP_ID, sort_order: i, active: true }));

  const runIds = Object.fromEntries(RUNS.map((run, i) => [run.key, fixedIds('run')[i]]));
  const runOf = (rider, leg) => RUNS.find((run) => run.leg === leg && rider.runs.includes(run.key));
  /** Be there by: the stop's time in the morning, the gate's on the way home. */
  const runTime = (rider, leg) => {
    const run = runOf(rider, leg);
    return leg === 'morning' ? run.stops.find(([stop]) => stop === rider.stop)[1] : run.campuses.find(([campus]) => campus === rider.van.campus)[1];
  };
  // Monday to Friday, or every day when it is shown at a weekend.
  const runs = RUNS.map((run, i) => ({ id: runIds[run.key], name: run.name, leg: run.leg, weekdays: isWorkday(today) ? [1, 2, 3, 4, 5] : null, active: true, sort_order: i }));
  const runStops = RUNS.flatMap((run) => {
    const places = [
      ...run.stops.map(([stop, time = null]) => ({ kind: 'stop', pickup_point_id: stopId(stop), route_id: null, time })),
      ...run.campuses.map(([campus, time]) => ({ kind: 'campus', pickup_point_id: null, route_id: route[campus].id, time })),
    ];
    // A return starts at the gates.
    const order = run.leg === 'morning' ? places : [...places.slice(run.stops.length), ...places.slice(0, run.stops.length)];
    return order.map(({ time, ...place }, i) => ({ run_id: runIds[run.key], ...place, position: i + 1, stop_time: time && `${time}:00` }));
  });

  const admins = [{ id: ids.admin, email: LOGINS.admin.email, full_name: 'Demo Admin', staff_role: 'owner' }];

  const drivers = DRIVERS.map((driver) => ({
    id: ids[driver.key], email: driver.email, full_name: driver.name, phone: driver.phone, active: true,
    usual_vehicle_id: coasterIds[VANS.findIndex((van) => van.driver === driver.key)],
    driving_since: driver.since, cnic_checked_on: addDays(today, -60), licence_checked_on: addDays(today, -60),
    licence_expires_on: addDays(today, driver.key === 'driver3' ? 21 : 540), police_check_on: addDays(today, -60),
  }));

  // Every row lists the same columns, so one save covers them all.
  const profileDefaults = {
    role: 'student', user_type: 'student', fee_status: 'unpaid', route_id: null, requested_route_id: null, pickup_point_id: null, pickup_area: null,
    preferred_morning: null, preferred_evening: null, departure_group_id: null, whatsapp_opt_in: false, wants_ac: false,
    approved_at: null, payment_transaction_id: null, guardian_name: null, guardian_phone: null, guardian_relation: null,
    gender: null, fee_start_date: null, fee_due_date: null,
  };
  const profiles = [
    ...riders.map((rider) => ({
      ...profileDefaults, id: rider.id, email: rider.email, full_name: rider.name, status: 'active', fee_status: rider.paid ? 'paid' : 'unpaid',
      institution: rider.institution, phone: `030000000${String(rider.index + 1).padStart(2, '0')}`, cnic_last4: String(1001 + rider.index),
      route_id: rider.route.id, pickup_point_id: stopId(rider.stop), pickup_area: rider.stop,
      preferred_morning: `${rider.morning}:00`, preferred_evening: '16:30:00',
      departure_group_id: GROUP_ID,
      gender: genderOf(rider.name), fee_start_date: rider.start, fee_due_date: rider.due,
      created_at: at(addDays(rider.start, -3), '10:00'), applied_at: at(addDays(rider.start, -3), '10:20'), approved_at: at(addDays(rider.start, -1), '12:00'),
      guardian_name: 'Parent (sample)', guardian_phone: '03000000201', guardian_relation: 'Father',
    })),
    ...APPLICANTS.map((applicant, i) => ({
      ...profileDefaults, id: ids[applicant.key], email: person(applicant).email, full_name: applicant.name, status: 'pending',
      institution: CAMPUS[applicant.campus].institution, phone: `030000000${90 + i}`, cnic_last4: String(1090 + i),
      requested_route_id: route[applicant.campus].id, departure_group_id: GROUP_ID, pickup_area: applicant.area, preferred_morning: '08:40:00', preferred_evening: '16:30:00',
      wants_ac: applicant.ac, created_at: ago(applicant.hoursAgo + 2), applied_at: ago(applicant.hoursAgo),
      gender: genderOf(applicant.name),
      guardian_name: 'Parent (sample)', guardian_phone: '03000000202', guardian_relation: 'Mother',
    })),
  ];

  const agreements = riders.map((rider) => ({ student_id: rider.id, version: 3 }));

  /* Booked days: plain times in the past weeks, runs from this week on. The demo
     student has nothing after this week, so booking for longer can be shown.
     No semester dates here: those would reach real students of that university. */
  const schedules = [];
  for (const rider of riders) {
    for (let back = -5; back <= WEEKS_BOOKED; back += 1) {
      if (back >= 1 && rider.key === 'student') continue;
      const start = addDays(week, back * 7);
      const days = back === 0 && !isWorkday(today) ? [...WORKDAYS, weekdayOf(today)] : WORKDAYS;
      for (const day of days) {
        const onRuns = back >= 0;
        schedules.push({
          student_id: rider.id, week_start: start, day_of_week: day, pickup_point_id: stopId(rider.stop),
          morning_departure: `${onRuns ? runTime(rider, 'morning') : rider.morning}:00`, evening_departure: `${onRuns ? runTime(rider, 'evening') : '16:30'}:00`,
          morning_run_id: onRuns ? runIds[runOf(rider, 'morning').key] : null, evening_run_id: onRuns ? runIds[runOf(rider, 'evening').key] : null,
        });
      }
    }
  }

  const pauses = [{ student_id: byKey.rider6.id, start_date: pause.start, end_date: pause.end, reason: 'Family trip' }];

  /* Past days, one finished trip per rider, as recorded before there were runs. */
  const absences = new Map([
    [`rider4:${history.at(-3)}`, true], [`rider4:${history.at(-8)}`, true], [`rider2:${history.at(-6)}`, true],
    ...LOW_SCORE_DAYS.map((back) => [`rider8:${history.at(back)}`, true]),
  ]);
  const trip = (rider, date) => ({
    student_id: rider.id, assignment_date: date, coaster_id: rider.coasterId, driver_id: rider.driverId, route_id: rider.route.id,
    driver_name: driverOf(rider.van.driver).name, driver_contact: driverOf(rider.van.driver).phone,
    seat_confirmed: true, confirmed_at: null, attendance_status: null, attendance_marked_at: null, driver_arrived_at: null, picked_up_at: null,
  });
  const finishedTrip = (rider, date, dayIndex) => {
    const late = (rider.index + dayIndex * 3) % 5;
    const missed = absences.has(`${rider.key}:${date}`);
    const arrived = at(date, rider.morning, late);
    return {
      ...trip(rider, date), confirmed_at: at(addDays(date, -1), '20:15'), attendance_status: missed ? 'absent' : 'present',
      attendance_marked_at: at(date, rider.morning, late + (missed ? 4 : 1)), driver_arrived_at: arrived, picked_up_at: missed ? null : at(date, rider.morning, late + 1),
    };
  };
  const assignments = riders.flatMap((rider) => history.map((date, i) => finishedTrip(rider, date, i)));

  /* Today's runs. The demo driver hasn't started any of his; the other two vans
     are as far along as the clock says. The database copies these rides to
     daily_assignments by itself. Tomorrow has no vans yet: Plan fills them in. */
  const tripIds = Object.fromEntries(RUNS.map((run, i) => [run.key, fixedIds('trip')[i]]));
  const runTrips = RUNS.map((run) => {
    const driver = driverOf(VANS[run.van].driver);
    const starts = (run.leg === 'morning' ? run.stops : run.campuses)[0][1];
    return {
      id: tripIds[run.key], run_id: runIds[run.key], run_date: today, leg: run.leg, name: run.name, starts_at: `${starts}:00`,
      coaster_id: coasterIds[run.van], driver_id: ids[driver.key], driver_name: driver.name, driver_contact: driver.phone,
    };
  });
  const runRiders = riders.flatMap((rider) =>
    ['morning', 'evening'].map((leg) => {
      const run = runOf(rider, leg);
      const time = runTime(rider, leg);
      const arrived = at(today, time, leg === 'morning' ? 1 : -5);
      const boarded = at(today, time, leg === 'morning' ? 2 : -1);
      const home = at(today, '17:45');
      const ran = VANS[run.van].driver !== 'driver';
      const on = ran && past(boarded);
      const confirmed = !UNCONFIRMED.includes(rider.key);
      return {
        student_id: rider.id, run_date: today, leg, run_id: runIds[run.key], trip_id: tripIds[run.key], route_id: rider.route.id,
        pickup_point_id: stopId(rider.stop), stop_name: rider.stop, stop_time: `${time}:00`, status: on ? 'boarded' : 'booked',
        seat_confirmed: confirmed, confirmed_at: confirmed ? at(addDays(today, -1), '20:15') : null,
        van_arrived_at: ran && past(arrived) ? arrived : null, boarded_at: on ? boarded : null, marked_at: on ? boarded : null,
        dropped_at: on && leg === 'evening' && past(home) ? home : null,
      };
    }),
  );
  // Saved after the rides, so the database marks them "not riding" itself.
  const skips = [{ student_id: byKey[SKIPS_TODAY].id, skip_date: today }];

  const ridersOn = (driverKey) => riders.filter((rider) => rider.van.driver === driverKey).length;
  const events = [];
  const checks = [];
  DRIVERS.forEach((driver, d) => {
    const coasterId = coasterIds[d];
    const day = (date, only) => {
      const base = { driver_id: ids[driver.key], trip_date: date, coaster_id: coasterId, problem_type: null, note: null, riders_notified: ridersOn(driver.key), resolved_at: null, trip_id: null };
      const tripFor = (leg) => (only ? tripIds[RUNS.find((run) => run.van === d && run.leg === leg).key] : null);
      const rows = [
        { ...base, trip_id: tripFor('morning'), leg: 'morning', kind: 'on_the_way', created_at: at(date, '06:50', d) },
        { ...base, trip_id: tripFor('morning'), leg: 'morning', kind: 'arrived', created_at: at(date, '08:20', d * 2) },
        { ...base, trip_id: tripFor('evening'), leg: 'evening', kind: 'on_the_way', created_at: at(date, '16:30', d) },
        { ...base, trip_id: tripFor('evening'), leg: 'evening', kind: 'arrived', created_at: at(date, '17:55', d * 2) },
      ];
      events.push(...rows.filter((row) => (!only || past(row.created_at))));
      if (!only || past(at(date, '06:40'))) {
        checks.push({ driver_id: ids[driver.key], coaster_id: coasterId, check_date: date, fuel_ok: true, tyres_ok: true, lights_ok: true, brakes_ok: true, mirrors_horn_ok: true, notes: null });
      }
    };
    history.slice(-10).forEach((date) => day(date, false));
    if (driver.key !== 'driver') day(today, true);
  });
  events.push({
    driver_id: ids.driver2, trip_date: history.at(-4), coaster_id: coasterIds[1], leg: 'morning', kind: 'problem', problem_type: 'traffic',
    note: 'Slow traffic at Faizabad', riders_notified: ridersOn('driver2'), created_at: at(history.at(-4), '07:30'), resolved_at: at(history.at(-4), '07:52'), trip_id: null,
  });

  /* Money. */
  const payments = [];
  const receipts = [];
  const sent = { method: 'online', paid_to: null, proof_path: null, reviewed_at: null };
  for (const rider of riders) {
    for (let back = 3; back >= 1; back -= 1) {
      const from = monthsBefore(rider.due, back);
      const paidOn = [addDays(from, rider.index % 4), today].sort()[0];
      const month = monthStart(from);
      payments.push({ student_id: rider.id, fee_month: month, period_start: from, amount: rider.route.price, paid_on: paidOn, recorded_at: at(paidOn, '00:30') });
      if (rider.key === 'student') {
        receipts.push({ ...sent, student_id: rider.id, fee_month: month, amount_pkr: rider.route.price, transaction_id: `DEMO-${month.slice(0, 7)}-01`, paid_on: paidOn, status: 'accepted', created_at: at(paidOn, '00:10'), reviewed_at: at(paidOn, '00:30') });
      }
    }
  }
  receipts.push({ ...sent, student_id: byKey.rider4.id, fee_month: monthStart(byKey.rider4.due), amount_pkr: byKey.rider4.route.price, transaction_id: 'DEMO-THIS-04', paid_on: today, status: 'pending', created_at: ago(5) });
  receipts.push({ ...sent, student_id: byKey.rider16.id, fee_month: monthStart(byKey.rider16.due), amount_pkr: byKey.rider16.route.price, method: 'cash', paid_to: 'Sajid Mehmood', transaction_id: null, paid_on: addDays(today, -1), status: 'pending', created_at: ago(3) });

  // The applicants' CNIC photos are a placeholder picture, saved by run.mjs.
  const applicantIds = APPLICANTS.map((applicant) => ids[applicant.key]);
  const cnics = [...riders.map((rider) => rider.id), ...applicantIds].map((id, i) => ({ student_id: id, cnic: `00000-${String(1000001 + i)}-0` }));
  const documents = applicantIds.flatMap((id) => DEMO_PHOTOS.map((kind) => ({ student_id: id, kind, path: `${id}/sample-${kind}.png`, status: 'pending' })));

  const spend = [];
  coasters.forEach((van, v) => {
    const driverId = ids[VANS[v].driver];
    const cost = (date, kind, amount, extra = {}) => spend.push({ coaster_id: van.id, driver_id: driverId, recorded_by: driverId, expense_date: date, kind, amount_pkr: amount, litres: null, odometer_km: null, note: null, ...extra });
    [-19, -14, -9, -4, -1].forEach((index, i) => {
      const litres = (v === 0 ? 42 : 30) + i;
      cost(history.at(index), 'fuel', litres * 275, { litres, odometer_km: 118_000 + v * 21_000 + i * 610 });
    });
    if (v === 1) cost(history.at(-6), 'repair', 6500, { note: 'Front brake pads' });
  });

  const expenses = [0, 1].flatMap((back) => {
    const month = monthStart(today, back);
    // Fuel and repairs repeat what the drivers logged, so both money screens agree.
    const logged = (kind) => spend.filter((row) => row.kind === kind && row.expense_date.startsWith(month.slice(0, 7))).reduce((sum, row) => sum + row.amount_pkr, 0);
    return [
      ['Driver Salary', 105_000, 'Three drivers'], ['Fuel', logged('fuel'), 'All vans'], ['Maintenance', logged('repair'), 'Repairs the drivers logged'],
      ['Tolls', 6200, 'Motorway and GT Road'], ['Rent', 30_000, 'Office'], ['Other', 3800, 'Phone and internet'], ['Maintenance', 14_500, 'Service and oil'],
    ].filter(([, amount]) => amount > 0).map(([category, amount, description]) => ({ category, amount, description, month: monthName(month), expense_date: month, route_id: null, created_by: ids.admin }));
  }).map((row, i) => ({ id: fixedIds('expense')[i], ...row }));

  /* People talking to the office. */
  const strikes = [
    { student_id: byKey.student.id, strike_date: history.at(-7), kind: 'kept_waiting', points: 0.5, note: 'Van waited 5 min', status: 'active', appeal_reason: null, appealed_at: null, created_at: at(history.at(-7), '07:31') },
    { student_id: byKey.rider4.id, strike_date: history.at(-3), kind: 'no_show', points: 1, note: 'Not at the stop', status: 'appealed', appeal_reason: 'I was unwell and told the driver the night before.', appealed_at: at(history.at(-3), '12:10'), created_at: at(history.at(-3), '07:15') },
    { student_id: byKey.rider4.id, strike_date: history.at(-8), kind: 'no_show', points: 1, note: 'Not at the stop', status: 'active', appeal_reason: null, appealed_at: null, created_at: at(history.at(-8), '07:15') },
...LOW_SCORE_DAYS.map((back) => ({ student_id: byKey.rider8.id, strike_date: history.at(back), kind: 'no_show', points: 1, note: 'Not at the stop', status: 'active', appeal_reason: null, appealed_at: null, created_at: at(history.at(back), '07:30') })),
  ].map((row) => ({ ...row, auto: true }));

  const ratings = [];
  riders.forEach((rider) => {
    [-2, -5, -9].forEach((index, i) => {
      const date = history.at(index);
      if (absences.has(`${rider.key}:${date}`)) return;
      const slip = (rider.index + i) % 6 === 4;
      ratings.push({ student_id: rider.id, trip_date: date, leg: 'morning', driver_id: rider.driverId, coaster_id: rider.coasterId, stars: slip ? 3 : 5 - ((rider.index + i) % 4 === 3 ? 1 : 0), issues: slip ? ['late'] : [], note: slip ? 'Came a little late' : null, created_at: at(date, '09:00') });
    });
  });

  const leave = [
    { driver_id: ids.driver3, start_date: addDays(today, 9), end_date: addDays(today, 10), reason: 'Family wedding', status: 'pending', decided_at: null, created_at: ago(20) },
    { driver_id: ids.driver2, start_date: addDays(today, -24), end_date: addDays(today, -23), reason: 'Medical check-up', status: 'approved', decided_at: ago(24 * 28), created_at: ago(24 * 29) },
  ];

  let saturday = addDays(today, 2);
  while (weekdayOf(saturday) !== 'Saturday') saturday = addDays(saturday, 1);
  const extras = [
    { student_id: byKey.rider9.id, ride_date: saturday, note: 'Saturday lab, morning only', status: 'waiting', fee: null, decided_at: null, created_at: ago(7) },
    { student_id: byKey.rider5.id, ride_date: history.at(-5), note: 'Extra class', status: 'given', fee: 500, decided_at: at(addDays(history.at(-5), -1), '18:00'), created_at: at(addDays(history.at(-5), -2), '18:00') },
  ];

  const incidents = [
    { reporter_id: ids.admin, kind: 'other', note: 'A rider left a laptop charger on EE-07. Kept at the office.', trip_date: history.at(-1), driver_id: ids.driver2, coaster_id: coasterIds[1], status: 'open', resolution: null, handled_at: null, created_at: at(history.at(-1), '09:10') },
    { reporter_id: ids.admin, kind: 'breakdown', note: 'Flat tyre near Golra Mor.', trip_date: history.at(-11), driver_id: ids.driver3, coaster_id: coasterIds[2], status: 'closed', resolution: 'Spare fitted, riders reached campus 20 minutes late.', handled_at: at(history.at(-11), '09:30'), created_at: at(history.at(-11), '07:40') },
  ];

  const messages = [
    { student_id: byKey.student.id, message: 'Can I get off at G-13 on Friday instead of B-17?', status: 'resolved', reply: 'Yes, that is fine. The driver has been told.', replied_at: ago(46), replied_by: 'Demo Admin', created_at: ago(50), admin_read_at: ago(47) },
    { student_id: byKey.rider7.id, message: 'My last paper finishes at 1 PM on Friday. Can I take the early return?', status: 'open', reply: null, replied_at: null, replied_by: null, created_at: ago(4), admin_read_at: null },
    { student_id: byKey.rider2.id, message: 'Please add my brother to the same van next month.', status: 'open', reply: null, replied_at: null, replied_by: null, created_at: ago(22), admin_read_at: null },
  ];

  // Only the sample group sees these.
  const notifications = [
    { title: 'Winter timings', message: 'Morning pickups move 10 minutes later from Monday. Check your new time under Book.', hours: 30 },
    { title: 'Fee reminder', message: 'Paid this month’s fee already? Send your receipt under Fees.', hours: 76 },
  ].map(({ hours, ...row }, i) => ({ id: fixedIds('notification')[i], ...row, type: 'general', target_type: 'departure_group', target_value: GROUP_ID, created_at: ago(hours) }));

  return [
    { table: 'departure_groups', rows: groups },
    { table: 'coasters', rows: coasters },
    // A stop that a real run uses stays when the demo is removed, so it may be there.
    { table: 'pickup_points', rows: stops, onConflict: 'id' },
    { table: 'time_options', rows: times },
    { table: 'admin_users', rows: admins },
    { table: 'drivers', rows: drivers },
    // Supabase made an empty profile for each account already.
    { table: 'profiles', rows: profiles, onConflict: 'id' },
    { table: 'student_cnics', rows: cnics },
    { table: 'student_documents', rows: documents },
    { table: 'ride_agreements', rows: agreements },
    { table: 'runs', rows: runs },
    { table: 'run_stops', rows: runStops },
    { table: 'weekly_schedules', rows: schedules },
    { table: 'seat_pauses', rows: pauses },
    { table: 'daily_assignments', rows: assignments },
    { table: 'run_trips', rows: runTrips },
    { table: 'run_riders', rows: runRiders },
    { table: 'ride_skips', rows: skips },
    { table: 'trip_events', rows: events },
    { table: 'vehicle_checks', rows: checks },
    // Marking a profile paid may have recorded this month's payment already.
    { table: 'fee_payments', rows: payments, onConflict: 'student_id,fee_month' },
    { table: 'fee_receipts', rows: receipts },
    { table: 'vehicle_expenses', rows: spend },
    { table: 'expenses', rows: expenses },
    { table: 'student_strikes', rows: strikes },
    { table: 'ride_ratings', rows: ratings },
    { table: 'driver_leave_requests', rows: leave },
    { table: 'extra_ride_requests', rows: extras },
    { table: 'incidents', rows: incidents },
    { table: 'help_messages', rows: messages },
    { table: 'notifications', rows: notifications },
  ];
}
