import type { Page } from '@playwright/test';
import { cors } from './student-tables';

// Made-up students and vans. It is Wednesday 9 December 2026, 11:00 AM.
const time = (id: string, kind: string, ride_time: string, closes_at: string | null = null, stops: [string, string, string][] = []) => ({
  id, kind, ride_time: `${ride_time}:00`, closes_at, active: true, ride_time_stops: stops.map(([stop, name, at]) => ({ stop_time: `${at}:00`, pickup_points: { id: stop, name, subsector: null } })),
});
const AREAS = ['Wah Cantt', 'Taxila', 'Hassan Abdal'];
type Rider = { student_id: string; full_name: string; phone: string; gender: string; institution: string; area: string; stop_id: string | null; ride_time_id: string; coaster_id: string | null; sent_coaster_id: string | null };
const people = (day: string, timeId: string, n: number): Rider[] => Array.from({ length: n }, (_, i) => ({
  student_id: `${day}-${timeId}-${i}`, full_name: `Student ${String.fromCharCode(65 + i)}`, phone: `0300000000${i}`, gender: i % 3 ? 'male' : 'female', institution: i % 2 ? 'NUST' : 'Air University', area: AREAS[i % 3], stop_id: i % 2 ? 's2' : 's1', ride_time_id: timeId, coaster_id: null, sent_coaster_id: null,
}));

/** A small stand-in for the office's tables. The real rules are tested in supabase/tests/vans_test.sh. */
export async function office(page: Page, start: { role?: string; missing?: boolean; empty?: boolean; /** Days an 'Exam Session' is published on, while today's departures have begun to leave. */ exam?: string[] } = {}) {
  const times = [
    time('a1', 'arrival', '08:30', null, [['s1', 'Qaiser Karyana', '06:40'], ['s2', 'Test stop', '06:55']]),
    time('d1', 'departure', '12:35', '10:00'), time('d2', 'departure', '14:35', '11:30'), time('d3', 'departure', '15:05', '12:00'), time('d4', 'departure', '17:40', '14:00'),
  ];
  const vans = [['v1', '101', 'Coaster', 4], ['v2', '202', 'Hiace', 3], ['v3', '303', 'Hiace', 17]].map(([id, coaster_number, vehicle_type, seat_capacity]) => ({ id, coaster_number, vehicle_type, seat_capacity, maintenance_status: 'active' }) as Record<string, unknown>);
  const drivers = [{ coaster_id: 'v1', name: 'Driver One', phone: '03000000001' }];
  const riders: Record<string, Rider[]> = {
    'departure|2026-12-09': [...people('t', 'd1', 6), ...people('t', 'd2', 5), ...people('t', 'd3', 2)],
    'departure|2026-12-10': people('n', 'd1', 3),
    'arrival|2026-12-09': people('t', 'a1', 4),
    'arrival|2026-12-10': people('n', 'a1', 7),
  };
  const onRoad: Record<string, unknown>[] = [];
  const cancelled: Record<string, unknown>[] = [];
  const gates = [{ ride_time_id: 'd2', university: 'Air University', leaves_at: '14:35:00' }, { ride_time_id: 'd2', university: 'NUST', leaves_at: '14:45:00' }];
  const plans: { id: string; name: string; next_day: string | null }[] = start.exam ? [{ id: 'exam', name: 'Exam Session', next_day: null }] : [];
  const setups: Record<string, unknown>[] = [];
  const planDays: { ride_date: string; plan_id: string }[] = (start.exam ?? []).map((ride_date) => ({ ride_date, plan_id: 'exam' }));
  const sectors: Record<string, unknown>[] = [];
  const universities = ['Air University', 'NUST', 'Bahria University'].map((university, i) => ({ id: `g${i}`, university, department: '', active: true }));
  // Fees: Student A owes one month, B two (and sent one receipt twice over), C gave cash, D has paid.
  const payer = (id: string, name: string, fee_start_date: string, fee_due_date: string) => ({ id, name, phone: '03000000009', university: 'NUST', fee: 14000, own_fee: null as number | null, fee_status: fee_due_date > '2026-12-09' ? 'paid' : 'unpaid', fee_start_date, fee_due_date, fee_extended_until: null });
  const sent = (id: string, student: string, name: string, month: string, more: Record<string, unknown>) => ({ id, student, name, fee: 14000, month, amount: 14000, method: 'online', paid_to: null, paid_on: '2026-12-08', number: null, picture: null, sent_at: '2026-12-08T09:00:00Z', same: null, paid: false, ...more });
  const money = {
    students: [payer('m1', 'Payer A', '2026-11-01', '2026-12-01'), payer('m2', 'Payer B', '2026-10-05', '2026-11-05'), payer('m3', 'Payer C', '2026-12-08', '2026-12-08'), payer('m4', 'Payer D', '2026-12-05', '2027-01-05')],
    waiting: [
      sent('r1', 'm2', 'Payer B', '2026-11-01', { amount: 13500, picture: 'm2/1.jpg', same: 'Payer D, December' }),
      sent('r2', 'm3', 'Payer C', '2026-12-01', { method: 'cash', paid_to: 'Hammad' }),
      sent('r3', 'm4', 'Payer D', '2026-12-01', { paid: true, picture: 'm4/1.jpg' }),
    ],
    cash: [{ id: 'c1', name: 'Payer D', amount: 14000, paid_to: 'Waleed', paid_on: '2026-12-05' }],
    takers: ['Waleed', 'Driver One (driver)'],
  };
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  const state = { problem: null as string | null, unpicked: 0, cutoff: '17:00' };
  const at = (date: unknown, id: unknown) => [...riders[`departure|${date}`], ...riders[`arrival|${date}`]].filter((rider) => rider.ride_time_id === id);
  const road = (body: Record<string, unknown>, more: Record<string, unknown>) => {
    const row = onRoad.find((item) => item.ride_date === body.p_date && item.ride_time_id === body.p_time && item.coaster_id === body.p_van);
    if (row) Object.assign(row, more);
    else onRoad.push({ ride_date: body.p_date, ride_time_id: body.p_time, coaster_id: body.p_van, road: null, late_minutes: 0, note: null, sent_note: null, ...more });
  };
  const rpc: Record<string, (body: Record<string, unknown>) => unknown> = {
    choose_van: (body) => at(body.p_date, body.p_time).filter((rider) => (body.p_students as string[]).includes(rider.student_id)).forEach((rider) => { rider.coaster_id = body.p_van as string | null; }),
    set_van_note: (body) => road(body, { note: body.p_note || null }),
    same_vans: (body) => {
      const left = at(body.p_date, body.p_time).filter((rider) => !rider.coaster_id);
      left.forEach((rider) => { rider.coaster_id = 'v3'; });
      return { date: '2026-12-08', filled: left.length, off: ['202'] };
    },
    save_departure: (body) => {
      const list = body.p_universities as { name: string; at: string }[];
      const row = { ride_time: `${list.length ? list.map((item) => item.at).sort()[0] : body.p_leaves}:00`, closes_at: body.p_closes as string, plan_id: body.p_plan };
      const id = (body.p_id as string) ?? `d${times.length}`;
      const old = times.find((item) => item.id === id);
      if (old) Object.assign(old, row, { plan_id: (old as { plan_id?: string }).plan_id });
      else times.push({ ...time(id, 'departure', '00:00'), ...row });
      for (let i = gates.length - 1; i >= 0; i -= 1) if (gates[i].ride_time_id === id) gates.splice(i, 1);
      gates.push(...list.map((item) => ({ ride_time_id: id, university: item.name, leaves_at: `${item.at}:00` })));
      return id;
    },
    save_arrival: (body) => {
      const list = body.p_stops as { id: string | null; name: string; area: string; at: string }[];
      const row = { ...time((body.p_id as string) ?? 'a9', 'arrival', body.p_time as string), ride_time_stops: list.map((stop, i) => ({ stop_time: `${stop.at}:00`, pickup_points: { id: stop.id ?? `n${i}`, name: stop.name, area: stop.area, subsector: null } })) };
      const i = times.findIndex((item) => item.id === row.id);
      times.splice(i < 0 ? times.length : i, i < 0 ? 0 : 1, row);
      return row.id;
    },
    remove_arrival: (body) => { times.find((item) => item.id === body.p_id)!.active = false; return null; },
    set_arrival_cutoff: (body) => { state.cutoff = body.p_time as string; return null; },
    office_payments: () => money,
    check_payment: (body) => {
      const i = money.waiting.findIndex((item) => item.id === body.p_id);
      const [item] = money.waiting.splice(i, 1);
      if (body.p_ok && body.p_paid_to) money.cash.push({ id: `c${item.id}`, name: item.name, amount: body.p_amount as number, paid_to: body.p_paid_to as string, paid_on: '2026-12-08' });
      if (body.p_ok) money.students.find((row) => row.id === item.student)!.fee_due_date = item.student === 'm2' ? '2026-12-05' : '2027-01-08';
      return null;
    },
    record_payment: (body) => { money.students.find((row) => row.id === body.p_student)!.fee_due_date = '2027-01-01'; return null; },
    set_student_fee: (body) => { Object.assign(money.students.find((row) => row.id === body.p_student)!, { own_fee: body.p_fee, fee: body.p_fee ?? 14000 }); return null; },
    remove_payment: () => null,
    hand_in_cash: () => { money.cash.splice(0); return 28000; },
    remind_fees: (body) => (body.p_students as string[]).length,
    add_university: (body) => { universities.push({ id: `g${universities.length}`, university: body.p_name as string, department: '', active: true }); return null; },
    show_university: (body) => { universities.find((item) => item.university === body.p_name)!.active = body.p_on as boolean; return false; },
    set_vans: (body) => {
      const list = body.p_vans as { van: string | null; note: string | null; students: string[] }[];
      list.forEach((row) => {
        rpc.choose_van({ ...body, p_students: row.students, p_van: row.van });
        if (row.van) rpc.set_van_note({ ...body, p_van: row.van, p_note: row.note });
      });
      return body.p_send ? rpc.send_vans(body) : 0;
    },
    save_task: (body) => {
      const old = plans.find((plan) => plan.id === body.p_id);
      if (old) Object.assign(old, { name: body.p_name, next_day: body.p_day });
      const id = old?.id ?? (rpc.save_plan(body) as string);
      plans.find((plan) => plan.id === id)!.next_day = body.p_day as string | null;
      return id;
    },
    revoke_task: (body) => {
      // A departure has left, so today stays.
      const from = start.exam && planDays[0].ride_date === '2026-12-09' ? 1 : 0;
      plans.find((plan) => plan.id === body.p_id)!.next_day = planDays[from].ride_date;
      planDays.splice(from);
      state.unpicked = 0;
      return null;
    },
    save_plan: (body) => {
      const id = `p${plans.length + 1}`;
      plans.push({ id, name: body.p_name as string, next_day: null });
      times.filter((item) => item.kind === 'departure' && ((item as { plan_id?: string }).plan_id ?? null) === body.p_from).forEach((item) => {
        times.push({ ...item, id: `${id}${item.id}`, plan_id: id } as (typeof times)[number]);
        gates.push(...gates.filter((gate) => gate.ride_time_id === item.id).map((gate) => ({ ...gate, ride_time_id: `${id}${item.id}` })));
      });
      return id;
    },
    set_plan_days: (body) => {
      const i = planDays.findIndex((item) => item.ride_date === body.p_from);
      if (i >= 0) planDays.splice(i, 1);
      if (body.p_plan) planDays.push({ ride_date: body.p_from as string, plan_id: body.p_plan as string });
      const moved = riders[`departure|${body.p_from}`] ?? [];
      if (body.p_plan) riders[`departure|${body.p_from}`] = [];
      state.unpicked = body.p_plan ? moved.length : 0;
      return state.unpicked;
    },
    send_vans: (body) => at(body.p_date, body.p_time).filter((rider) => {
      const on = onRoad.find((item) => item.ride_date === body.p_date && item.ride_time_id === body.p_time && item.coaster_id === rider.coaster_id);
      const told = rider.sent_coaster_id !== rider.coaster_id || (on?.note && on.note !== on.sent_note);
      rider.sent_coaster_id = rider.coaster_id;
      return told;
    }).length + 0 * onRoad.map((item) => { item.sent_note = item.note; return 0; }).length,
    set_van_road: (body) => road(body, { road: body.p_road || null }),
    set_van_late: (body) => { road(body, { late_minutes: body.p_minutes }); return at(body.p_date, body.p_time).filter((rider) => rider.sent_coaster_id === body.p_van).length; },
    cancel_departure: (body) => { cancelled.push({ ride_date: body.p_date, ride_time_id: body.p_time, moved_to: body.p_to }); const moved = at(body.p_date, body.p_time); moved.forEach((rider) => Object.assign(rider, { ride_time_id: body.p_to, coaster_id: null, sent_coaster_id: null })); return moved.length; },
    save_van: (body) => {
      const row = { coaster_number: body.p_number, vehicle_type: body.p_type || 'Van', seat_capacity: body.p_seats, maintenance_status: body.p_running ? 'active' : 'maintenance' };
      const old = vans.find((van) => van.id === body.p_id);
      if (old) Object.assign(old, row);
      else vans.push({ id: `v${vans.length + 1}`, ...row });
      return 'ok';
    },
  };
  await page.route('**/storage/v1/object/**', (route) => (route.request().url().includes('/sign/') && route.request().method() === 'POST'
    ? route.fulfill({ json: { signedURL: '/object/receipt.svg' }, headers: cors })
    : route.fulfill({ contentType: 'image/svg+xml', headers: cors, body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="360"><rect width="300" height="360" fill="#e8f3ec"/><text x="40" y="180" font-size="24">Test receipt</text></svg>' })));
  await page.route('**/rest/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const name = url.pathname.split('/rest/v1/')[1];
    const send = (json: unknown, status = 200) => route.fulfill({ json, status, headers: cors });
    if (request.method() === 'OPTIONS') return route.fulfill({ headers: cors });
    if (name === 'admin_users') return send([{ id: 'u1', staff_role: start.role ?? 'owner' }]);
    if (start.missing && ['rpc/office_payments', 'rpc/office_riders', 'rpc/office_unpicked', 'van_drivers', 'ride_vans', 'cancelled_rides', 'departure_universities', 'ride_plans', 'plan_days', 'uni_sectors', 'van_setups'].includes(name)) return send({ code: 'PGRST205', message: 'Could not find the table in the schema cache' }, 404);
    if (name === 'rpc/office_riders') { const body = request.postDataJSON(); return send(riders[`${body.p_kind}|${body.p_date}`] ?? []); }
    if (name === 'ride_times' && request.method() !== 'GET') {
      const body = request.postDataJSON();
      calls.push({ name: `${request.method()} ride_times`, body });
      const id = url.searchParams.get('id')?.slice(3);
      if (id) Object.assign(times.find((item) => item.id === id)!, body);
      else times.push({ ...time(`d${times.length}`, 'departure', body.ride_time), closes_at: body.closes_at });
      return route.fulfill({ status: 204, headers: cors });
    }
    if (name.startsWith('rpc/') && rpc[name.slice(4)]) {
      const body = request.postDataJSON();
      if (name !== 'rpc/office_payments') calls.push({ name: name.slice(4), body });
      return state.problem && name !== 'rpc/office_payments' ? send({ code: '23514', message: state.problem }, 400) : send(rpc[name.slice(4)](body) ?? null);
    }
    if (name === 'ride_times') return send((start.empty ? [] : [...times]).sort((a, b) => a.ride_time.localeCompare(b.ride_time)));
    if (name === 'rpc/office_unpicked') return send(request.postDataJSON().p_date === '2026-12-10' ? state.unpicked : 0);
    if (name === 'departure_universities') return send(gates);
    if (name === 'ride_plans') return send(plans);
    if (name === 'plan_days') return send(planDays);
    if (name === 'van_setups') {
      if (request.method() === 'GET') return send(setups);
      const id = url.searchParams.get('id')?.slice(3);
      const body = request.method() === 'DELETE' ? {} : request.postDataJSON();
      calls.push({ name: `${request.method()} van_setups`, body });
      if (request.method() === 'DELETE') setups.splice(0);
      else if (id) Object.assign(setups.find((item) => item.id === id)!, body);
      else setups.push({ id: `u${setups.length + 1}`, ...body });
      return route.fulfill({ status: 204, headers: cors });
    }
    if (name === 'uni_sectors') {
      if (request.method() === 'GET') return send(sectors);
      calls.push({ name: `${request.method()} uni_sectors`, body: request.postDataJSON() });
      sectors.push({ id: `s${sectors.length + 1}`, ...request.postDataJSON() });
      return route.fulfill({ status: 204, headers: cors });
    }
    if (name === 'fee_payments') return send([{ id: 'f1', fee_month: '2026-11-01', amount: 14000, paid_on: '2026-11-02', method: 'cash', paid_to: 'Hammad' }]);
    if (name === 'departure_groups') return send(universities);
    if (name === 'coasters') return send(start.empty ? [] : vans);
    if (name === 'van_drivers') return send(drivers);
    if (name === 'ride_vans') return send(onRoad);
    if (name === 'cancelled_rides') return send(cancelled);
    if (name === 'app_settings') return send({ value: { arrival_cutoff: state.cutoff, departure_cutoff: '10:00', days: [1, 2, 3, 4, 5] } });
    if (name === 'holidays') return send([]);
    return route.fallback();
  });
  return { calls, state, riders };
}
