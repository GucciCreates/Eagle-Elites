// Minimal stand-in for Supabase's REST + Auth APIs used by the end-to-end tests.
// Sample data only; no real people. Run: node tests/e2e/fake-supabase.mjs
import http from 'node:http';

const PORT = Number(process.env.FAKE_SUPABASE_PORT || 54321);
// The tests pin this (FAKE_TODAY) so sample dates match the test browser's clock.
const today = process.env.FAKE_TODAY || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'staff@example.test' };

const students = [
  ['s1', 'Ayesha Khan', 'Air University', 'active', 'paid'],
  ['s2', 'Bilal Ahmed', 'NUST', 'active', 'unpaid'],
  ['s3', 'Hira Malik', 'Bahria University', 'active', 'paid'],
  ['s4', 'Usman Tariq', 'FAST-NUCES', 'pending', 'unpaid'],
].map(([id, full_name, institution, status, fee_status], i) => ({
  id, full_name, institution, status, fee_status, role: 'student', email: `${id}@example.test`,
  route_id: `r${(i % 3) + 1}`, phone: `0300123456${i}`, cnic_last4: `12${i}4`, whatsapp_opt_in: true,
  gender: i % 2 ? 'male' : 'female', guardian_name: 'Khalid Khan', guardian_relation: 'Father', guardian_phone: '+923007654321',
  // Paid until later this month, or owing since the 1st (status paid / unpaid).
  ...(status === 'active' ? { fee_start_date: '2026-11-01', fee_due_date: fee_status === 'paid' ? '2027-01-01' : `${today.slice(0, 7)}-01`, fee_extended_until: null } : {}),
  created_at: '2026-11-01T08:00:00Z', applied_at: '2026-11-20T08:00:00Z', payment_reference: `EE-TEST${i}`, amount_due: 9500,
}));

const data = {
  routes: [
    { id: 'r1', name: 'Wah Cantt → Islamabad', price: 9500 },
    { id: 'r2', name: 'Rawalpindi → H-11 / NUST', price: 8000 },
    { id: 'r3', name: 'Hassan Abdal → E-9 / Air Uni', price: 11000 },
  ],
  'rpc/route_availability': [
    { route_id: 'r1', seats_left: 14 },
    { route_id: 'r2', seats_left: 3 },
    { route_id: 'r3', seats_left: 0 },
  ],
  pickup_zones: ['Hassan Abdal', 'Wah Cantt (Br 1–3)', 'GT Road / Taxila', 'B-17 MultiGardens', 'Saddar'].map((name) => ({ name })),
  departure_groups: ['Air University', 'Bahria University', 'NUST', 'FAST-NUCES'].map((university, i) => ({
    id: `g${i}`, university, department: 'All programs', active: true,
  })),
  // The office's time list: general times, plus one only for NUST (g2).
  time_options: [
    { id: 't1', kind: 'arrival', time_value: '07:10:00', group_id: null, active: true, sort_order: 0 },
    { id: 't2', kind: 'arrival', time_value: '08:40:00', group_id: null, active: true, sort_order: 0 },
    { id: 't3', kind: 'departure', time_value: '16:30:00', group_id: null, active: true, sort_order: 0 },
    { id: 't4', kind: 'arrival', time_value: '06:30:00', group_id: 'g2', active: true, sort_order: 0 },
  ],
  admin_users: [{ id: 'u1', staff_role: 'owner' }],
  app_settings: [{ key: 'operations', value: { skip_cutoff: '21:00', auto_plan: true, trip_whatsapp: true } }],
  ride_skips: [],
  drivers: [{ id: 'u1', email: 'driver@example.test', full_name: 'Imran Ali', phone: '03001112223', active: true }],
  profiles: students,
  coasters: [{ id: 'c1', coaster_number: 'EE-12', vehicle_type: 'Coaster', seat_capacity: 26, maintenance_status: 'active', default_route_id: 'r1' }],
  daily_assignments: students.slice(0, 3).map((s, i) => ({
    id: `a${i}`, student_id: s.id, assignment_date: today, driver_id: 'u1', driver_name: 'Imran Ali',
    driver_contact: '03001112223', coaster_id: 'c1', seat_confirmed: i === 0,
    attendance_status: i === 0 ? 'present' : null, coasters: { coaster_number: 'EE-12', seat_capacity: 26 },
    profiles: { full_name: s.full_name, route_id: s.route_id },
  })),
  'rpc/driver_trip_roster': students.slice(0, 3).map((s) => ({
    student_id: s.id, full_name: s.full_name, institution: s.institution, cnic_last4: s.cnic_last4,
  })),
  pickup_points: [
    ['B-17 MultiGardens', 'r2'], ['D-17 Society', 'r2'], ['Saddar', 'r2'],
    ['Wah Model Town', 'r1'], ['GT Road / Taxila', 'r1'], ['New City Phase II', 'r1'],
    ['Hassan Abdal', 'r3'], ['GT Road / Taxila', 'r3'],
  ].map(([name, route_id], i) => ({ id: `p${i}`, name, route_id })),
  'rpc/driver_trip_stops': students.slice(0, 3).map((s, i) => ({
    student_id: s.id, full_name: s.full_name, institution: s.institution, cnic_last4: s.cnic_last4,
    pickup_point: ['B-17 MultiGardens', 'Saddar', null][i], morning_time: ['07:10:00', '07:25:00', null][i], evening_time: '16:30:00',
    phone: s.phone,
  })),
  trip_events: [{
    id: 'e1', driver_id: 'u1', trip_date: today, leg: 'morning', kind: 'problem', problem_type: 'traffic',
    note: 'Stuck near Golra Mor', created_at: `${today}T02:10:00Z`, resolved_at: null, riders_notified: 2,
  }],
  vehicle_checks: [],
  vehicle_expenses: [
    { id: 'x1', expense_date: today, kind: 'fuel', amount_pkr: 18500, litres: 65, odometer_km: 182340, note: null, receipt_path: null, coaster_id: 'c1', driver_id: 'u1', coasters: { coaster_number: 'EE-12' }, drivers: { full_name: 'Imran Ali' } },
    { id: 'x2', expense_date: today, kind: 'repair', amount_pkr: 4200, litres: null, odometer_km: null, note: 'Wiper blades', receipt_path: null, coaster_id: 'c1', driver_id: null, coasters: { coaster_number: 'EE-12' }, drivers: null },
  ],
  driver_leave_requests: [
    { id: 'l1', driver_id: 'u1', start_date: '2026-12-20', end_date: '2026-12-21', reason: 'Family wedding', status: 'pending', created_at: '2026-12-01T08:00:00Z', drivers: { full_name: 'Imran Ali', phone: '03001112223' } },
  ],
  fee_receipts: [
    { id: 'f1', student_id: 's2', fee_month: `${today.slice(0, 7)}-01`, amount_pkr: 8000, method: 'online', paid_to: null, paid_on: today, transaction_id: 'TX-0000-TEST', proof_path: null, status: 'pending', review_note: null, created_at: `${today}T05:00:00Z`, profiles: { full_name: 'Bilal Ahmed', fee_due_date: `${today.slice(0, 7)}-01`, routes: { name: 'Rawalpindi → H-11 / NUST', price: 8000 } } },
  ],
  student_cnics: [],
  // Personal reminders (migration 20261226000000): nothing waiting.
  inbox_messages: [],
  student_documents: ['photo', 'cnic_front', 'cnic_back', 'guardian_front', 'guardian_back'].map((kind) => ({
    id: `d-${kind}`, student_id: 's4', kind, path: `s4/${kind}.jpg`, status: 'pending', reason: null,
  })),
  student_strikes: [
    { id: 'k1', student_id: 's2', strike_date: today, kind: 'no_show', points: 1, note: null, auto: true, status: 'appealed', appeal_reason: 'I told the driver on the phone', decision_note: null, created_at: `${today}T03:00:00Z`, profiles: { full_name: 'Bilal Ahmed', phone: '03001234561' } },
    { id: 'k2', student_id: 's3', strike_date: today, kind: 'kept_waiting', points: 0.5, note: 'Van waited 6 min', auto: true, status: 'active', appeal_reason: null, decision_note: null, created_at: `${today}T03:00:00Z`, profiles: { full_name: 'Hira Malik', phone: '03001234562' } },
  ],
  ride_ratings: [
    { driver_id: 'u1', trip_date: today, stars: 4, issues: ['late'], note: 'A few minutes late' },
    { driver_id: 'u1', trip_date: today, stars: 5, issues: [], note: null },
  ],
  seat_pauses: [],
  incidents: [
    { id: 'i1', reporter_id: 's2', reporter_role: 'student', kind: 'sos', note: 'SOS from the student app.', trip_date: today, driver_id: 'u1', latitude: 33.6844, longitude: 73.0479, status: 'open', resolution: null, created_at: `${today}T02:30:00Z`, drivers: { full_name: 'Imran Ali' }, coasters: { coaster_number: 'EE-12' } },
  ],
  extra_ride_requests: [
    { id: 'q1', student_id: 's3', ride_date: '2099-01-05', note: 'Morning only', status: 'waiting', created_at: `${today}T04:00:00Z`, fee: null, fee_paid_at: null, profiles: { full_name: 'Hira Malik', routes: { name: 'Rawalpindi → H-11 / NUST' } } },
    { id: 'q2', student_id: 's4', ride_date: '2000-01-03', note: null, status: 'given', created_at: '2000-01-01T04:00:00Z', fee: '500.00', fee_paid_at: null, profiles: { full_name: 'Bilal Ahmed', routes: { name: 'Rawalpindi → H-11 / NUST' } } },
  ],
  van_locations: [],
  fee_payments: [],
  admin_private_settings: [{ key: 'daily_summary', value: { enabled: false, phone: '' } }],
  holidays: [{ id: 'h1', date: '2026-12-25', reason: 'Quaid-e-Azam Day' }],
  semesters: [{ id: 'm1', university: 'NUST', starts_on: '2026-09-01', ends_on: '2027-01-22' }],
  term_breaks: [{ id: 'b1', university: 'NUST', starts_on: '2026-12-28', ends_on: '2026-12-31', reason: 'Winter break' }],
  // Who books and doesn't come, who has nothing booked next week, and which vans are too full.
  'rpc/office_payments': { students: [], waiting: [], cash: [], takers: [] },
  'rpc/missed_riders': [{ id: 's2', name: 'Bilal Ahmed', phone: '03001234561', university: 'NUST', streak: 4, absent: 4, recorded: 9, last_rode: '2026-12-02', ahead: 12, answer: null, answered_on: null, ask: true }],
  'rpc/week_outlook': [
    { id: 's1', name: 'Ayesha Khan', phone: '03001234560', university: 'Air University', state: 'booked', rides: [{ date: '2026-12-14', morning: '07:10:00', evening: '16:30:00' }], last_ride: '2027-01-15' },
    { id: 's3', name: 'Hira Malik', phone: '03001234562', university: 'Bahria University', state: 'empty', rides: [], last_ride: '2026-12-11' },
  ],
  'rpc/full_runs': [{ date: '2026-12-14', run_id: 'run1', name: 'Morning 1', leg: 'morning', booked: 34, seats: 28, time: '07:10:00' }],
  notifications: [{ id: 'n1', title: 'Winter timings', message: 'Pickups move 15 minutes later.', created_at: '2026-11-25T09:00:00Z' }],
};

// FAKE_PROFILE_STATUS puts the signed-in user's own profile at an onboarding
// stage (incomplete, payment_pending, pending, rejected) for onboarding tests.
if (process.env.FAKE_PROFILE_STATUS) {
  data.profiles = [{ ...students[0], id: 'u1', status: process.env.FAKE_PROFILE_STATUS, amount_due: 10500, payment_reference: 'EE-7K3P9', applied_at: new Date(Date.now() - 3 * 3600e3).toISOString(), requested_route_id: 'r1', wants_ac: false, routes: { name: 'Wah Cantt → Islamabad' } }, ...students.slice(1)];
  data.admin_users = [];
}

http
  .createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range');
    if (req.method === 'OPTIONS') return res.end();
    if (req.url.startsWith('/auth/v1/user')) return res.end(JSON.stringify(user));
    if (req.url.startsWith('/auth/v1/logout')) {
      res.statusCode = 204;
      return res.end();
    }
    const match = req.url.match(/^\/rest\/v1\/([a-z_/]+)/);
    if (!match) {
      res.statusCode = 404;
      return res.end('{}');
    }
    let rows = data[match[1]] ?? [];
    // Honour ?id=eq.<id> so "my own row" lookups return one row, like PostgREST.
    const idFilter = new URL(req.url, 'http://x').searchParams.get('id');
    if (idFilter?.startsWith('eq.')) rows = rows.filter((row) => String(row.id) === idFilter.slice(3));
    if (req.method === 'HEAD') {
      // Count requests (select(..., { count: 'exact', head: true })): honour
      // simple eq filters and answer with a Content-Range total like PostgREST.
      for (const [key, value] of new URL(req.url, 'http://x').searchParams) {
        if (value.startsWith('eq.') && rows.some((row) => key in row)) rows = rows.filter((row) => String(row[key]) === value.slice(3));
      }
      res.setHeader('Content-Range', rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0');
      return res.end();
    }
    if (String(req.headers.accept || '').includes('vnd.pgrst.object')) {
      if (!rows.length) {
        res.statusCode = 406;
        return res.end(JSON.stringify({ code: 'PGRST116', message: 'no rows' }));
      }
      return res.end(JSON.stringify(rows[0]));
    }
    res.end(JSON.stringify(rows));
  })
  .listen(PORT, '127.0.0.1', () => console.log(`fake supabase on ${PORT}`));
