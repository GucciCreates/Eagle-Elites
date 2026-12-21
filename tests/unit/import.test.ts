import { describe, expect, it } from 'vitest';
import { LISTS, listOf, readHeader, setCells, templateCsv, type ListKey, type Lists } from '@/lib/import/lists';
import { closest, monthsLater, readDate, readDays, readGrid, readNumber, readTime, toCsv } from '@/lib/import/parse';
import { isPlaceholderEmail, shownEmail } from '@/lib/import/email';
import { planImport, questionsText, type World } from '@/lib/import/plan';

const EMPTY: World = {
  today: '2026-12-22', tomorrowClosed: false, areas: [{ id: 'area-1', name: 'Area One' }], sectors: [], universities: [], groups: [], homeRoutes: [], stops: [], links: [], shifts: [], gateTimes: [], runs: [],
  vans: [], drivers: [], riders: [], bookings: [], semesters: [],
};
const sheet = (list: ListKey, ...rows: string[][]): string[][] => [listOf(list).columns.map((column) => column.name), ...rows];
const rider = (over: Partial<Record<string, string>> = {}) => {
  const cells: Record<string, string> = {
    name: 'Rider One', phone: '0300 0000011', email: 'one@example.com', gender: 'F', university: 'Uni One', route: 'Route A', stop: 'Stop 2', days: 'Mon-Fri', arrival: '1st shift', departure: '1st departure', due: '15 Jan 2027', ...over,
  };
  return listOf('riders').columns.map((column) => cells[column.key] ?? '');
};
const lists = (over: Lists = {}): Lists => ({
  universities: sheet('universities', ['Uni One', 'Sector A', '10,000']),
  routes: sheet('routes', ['Route A', '', 'Stop 1', '0', 'Sector A', '50'], ['', '', 'Stop 2', '10', '', '']),
  shifts: sheet('shifts', ['Sector A', 'Arrival', '1st shift', '8:00 AM', '8:00 AM', ''], ['Sector A', 'Departure', '1st departure', '2:00 PM', '12:30 PM', '']),
  vans: sheet('vans', ['Van 1', 'Coaster', '28', 'Route A', '']),
  drivers: sheet('drivers', ['Driver One', '0300 0000001', 'driver@example.com', '', 'van-1', '']),
  riders: sheet('riders', rider()),
  ...over,
});
const plan = (input: Lists, world: World = EMPTY, owner = true) => {
  let next = 0;
  return planImport(input, world, { owner, newId: () => `id-${(next += 1)}` });
};
/** The world as it is after saving a plan, so a second import can be tried on it. */
function after(input: Lists): World {
  const { payload } = plan(input);
  return {
    ...EMPTY,
    sectors: payload.sectors,
    universities: payload.universities.map((item) => ({ id: item.id, name: item.name, price: item.price, sectorId: item.sector_id })),
    groups: payload.universities.map((item) => ({ id: `g-${item.id}`, university: item.name, active: true })),
    homeRoutes: payload.home_routes.map((item) => ({ id: item.id, name: item.name, areaId: item.area_id, active: true })),
    stops: payload.stops.map((item) => ({ id: item.id, name: item.name, homeRouteId: item.home_route_id, position: item.position, minutes: item.minutes, active: true })),
    links: payload.links.map((item) => ({ homeRouteId: item.home_route_id, sectorId: item.sector_id, minutes: item.minutes })),
    shifts: payload.shifts.map((item) => ({ id: item.id, sectorId: item.sector_id, leg: item.leg, name: item.name, time: item.time, weekdays: item.weekdays, active: item.active, extra: 0 })),
    runs: payload.home_routes.flatMap((route) => payload.shifts.map((shift) => ({ id: `run:${route.id}:${shift.id}`, homeRouteId: route.id, shiftId: shift.id, off: false }))),
    vans: payload.vans.map((item) => ({ id: item.id, number: item.number, type: item.type, seats: item.seats, homeRouteId: item.home_route_id, sectorId: item.sector_id, status: 'active' })),
    drivers: payload.drivers.map((item) => ({ id: item.id, name: item.name, phone: item.phone, email: item.email, cnic: item.cnic, vanId: item.van_id, licence: item.licence, active: true })),
    riders: payload.riders.map((item) => ({ id: item.id, name: item.name, phone: item.phone, email: item.email, status: 'active', gender: item.gender, universityId: item.route_id, stopId: item.stop_id, kind: item.kind, ac: item.ac, feeStart: item.fee_start, feeDue: item.fee_due, guardian: item.guardian, relation: item.relation, guardianPhone: item.guardian_phone })),
    bookings: payload.rides.map((ride) => ({ studentId: ride.student_id, startsOn: ride.from, endsOn: '2027-01-22', days: Object.fromEntries(Object.entries(ride.days).map(([day, slot]) => [day, { morning_run_id: `run:${slot.route}:${slot.arrival}`, evening_run_id: `run:${slot.route}:${slot.departure}` }])) })),
  };
}

describe('reading a pasted sheet', () => {
  it('reads Excel cells, CSV and semicolons, and keeps the sheet’s row numbers', () => {
    expect(readGrid('Name\tPhone\nA\t1\n')).toEqual([['Name', 'Phone'], ['A', '1']]);
    expect(readGrid('\ufeffName,Phone\r\n"Khan, ""A""",1\r\n')).toEqual([['Name', 'Phone'], ['Khan, "A"', '1']]);
    expect(readGrid('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']]);
    expect(readGrid('\nName\n\nA\n\n')).toEqual([[''], ['Name'], [''], ['A']]);
    expect(readGrid('a\tb\n"two\nlines"\tx')).toEqual([['a', 'b'], ['two lines', 'x']]);
  });
  it('writes files Excel can open and never a formula', () => {
    expect(toCsv([['=1+1', 'a,b']])).toBe('\ufeff\'=1+1,"a,b"\r\n');
    for (const list of LISTS) expect(readGrid(templateCsv(list))).toEqual([list.columns.map((column) => column.name)]);
  });
  it('finds columns by the names an office already uses', () => {
    const header = readHeader(listOf('routes'), ['Route', 'Stop name', 'Sector', 'Colour']);
    expect(header.at).toEqual({ route: 0, stop: 1, sector: 2 });
    expect(header.unused).toEqual(['Colour']);
    expect(readHeader(listOf('riders'), ['Name']).missing).toContain('Phone');
  });
});

describe('reading a cell', () => {
  it('reads clear times and refuses to guess the rest', () => {
    for (const [text, leg, time] of [['8:00 AM', 'morning', '08:00'], ['8am', 'morning', '08:00'], ['12:30 PM', 'evening', '12:30'], ['14:00', 'evening', '14:00'], ['8:00:00 AM', 'morning', '08:00'], ['8:00', 'morning', '08:00'], ['12:05 am', 'morning', '00:05']] as const) expect(readTime(text, leg).value, text).toBe(time);
    for (const [text, leg] of [['2:00', 'evening'], ['2:30', 'morning'], ['8', 'morning'], ['25:00', 'morning'], ['13:00 PM', 'evening'], ['soon', 'morning']] as const) expect(readTime(text, leg).problem, text).toBeTruthy();
  });
  it('reads dates day first', () => {
    for (const text of ['15 Jan 2027', '15/1/2027', '15-01-27', '2027-01-15', 'Jan 15, 2027', 'Fri, 15 January 2027', '15-Jan-27']) expect(readDate(text).value, text).toBe('2027-01-15');
    expect(readDate('1/15/2027').problem).toContain('month first');
    expect(readDate('31 Feb 2027').problem).toBeTruthy();
    expect(readDate('January').problem).toBeTruthy();
  });
  it('reads days, numbers and months', () => {
    expect(readDays('Mon-Fri').value).toEqual([1, 2, 3, 4, 5]);
    expect(readDays('Mon, Wed & Thurs').value).toEqual([1, 3, 4]);
    expect(readDays('Monday to Thursday').value).toEqual([1, 2, 3, 4]);
    expect(readDays('daily').problem).toBeTruthy();
    expect(readDays('M W F').problem).toBeTruthy();
    expect(readNumber('Rs. 10,000', 1, 99999, 'x').value).toBe(10000);
    expect(readNumber('10.5', 1, 99, 'x').problem).toBeTruthy();
    expect(readNumber('28 seats', 1, 100, 'x').value).toBe(28);
    expect(monthsLater('2027-01-31', 1)).toBe('2027-02-28');
    expect(monthsLater('2027-01-15', -1)).toBe('2026-12-15');
    expect(closest('Rout A', ['Route A', 'Other'])).toBe('Route A');
  });
});

describe('checking the lists', () => {
  it('plans a whole go-live from empty', () => {
    const { preview, payload } = plan(lists());
    expect([preview.problems, preview.questions, preview.ready]).toEqual([[], [], true]);
    // Friday leaves at another time, so the departure is two shifts.
    expect(payload.shifts.map((shift) => [shift.leg, shift.time, shift.weekdays])).toEqual([['morning', '08:00', [1, 2, 3, 4, 5]], ['evening', '14:00', [1, 2, 3, 4]], ['evening', '12:30', [5]]]);
    expect(payload.rides[0]).toMatchObject({ kind: 'month', from: '2026-12-23' });
    expect(payload.rides[0].days[5].departure).toBe(payload.shifts[2].id);
    expect(payload.riders[0]).toMatchObject({ phone: '+923000000011', fee_start: '2026-12-15', fee_due: '2027-01-15', is_new: true });
    expect(payload.drivers[0].van_id).toBe(payload.vans[0].id);
    expect(preview.tomorrow).toMatchObject({ date: '2026-12-23', riders: 1 });
  });
  it('finds nothing to do the second time', () => {
    const { preview, payload } = plan(lists(), after(lists()));
    expect(preview.problems).toEqual([]);
    expect(Object.values(payload).flat()).toEqual([]);
    expect(preview.ready).toBe(false);
  });
  it('asks for a missing fee, time and seat count, and holds back only what needs them', () => {
    const two = lists({
      universities: sheet('universities', ['Uni One', 'Sector A', '10,000'], ['Uni Two', 'Sector A', '']),
      vans: sheet('vans', ['Van 1', 'Coaster', '', 'Route A', '']),
      riders: sheet('riders', rider(), rider({ name: 'Rider Two', phone: '0300 0000012', email: '', university: 'Uni Two' })),
    });
    const { preview, payload } = plan(two);
    expect(preview.problems).toEqual([]);
    expect(preview.questions.map((item) => [item.list, item.row, item.waits])).toEqual([['universities', 3, 1], ['vans', 2, 1]]);
    expect(payload.universities.map((item) => item.name)).toEqual(['Uni One']);
    expect([payload.vans, payload.drivers]).toEqual([[], []]);
    expect(payload.riders.map((item) => item.name)).toEqual(['Rider One']);
    expect(questionsText(preview.questions)).toContain('1. What is the monthly fee for Uni Two?');
  });
  it('asks about an empty Friday but takes “no” as an answer', () => {
    const friday = (cell: string) => plan(lists({ shifts: sheet('shifts', ['Sector A', 'Arrival', '1st shift', '8:00 AM', cell, ''], ['Sector A', 'Departure', '1st departure', '2:00 PM', '2:00 PM', '']) }));
    const asked = friday('');
    expect(asked.preview.questions).toHaveLength(1);
    expect(asked.preview.questions[0]).toMatchObject({ list: 'shifts', row: 2, column: 'friday', waits: 1 });
    // The other days still go ahead.
    expect(Object.keys(asked.payload.rides[0].days)).toEqual(['1', '2', '3', '4']);
    expect(friday('no').preview.problems[0].text).toContain('doesn’t run on Fri');
  });
  it('says what is wrong with its row, and saves nothing', () => {
    const wrong = (over: Lists) => { const { preview } = plan(lists(over)); expect(preview.ready).toBe(false); return preview.problems.map((item) => `${item.row}: ${item.text}`); };
    expect(wrong({ riders: sheet('riders', rider({ phone: '12345' })) })[0]).toContain('2: “12345” is not a mobile number');
    expect(wrong({ riders: sheet('riders', rider({ stop: 'Stop 3' })) })[0]).toContain('Did you mean');
    expect(wrong({ riders: sheet('riders', rider(), rider({ name: 'Someone Else', email: '' })) })[0]).toContain('3: Row 2 (Rider One) has the same phone number');
    expect(wrong({ routes: sheet('routes', ['Route A', '', 'Stop 1', '0', 'Sector A', '50'], ['Route A', '', 'Stop 2', '20', '', ''], ['Route A', '', 'Stop 3', '10', '', '']) })[0]).toContain('Check the road order');
    expect(wrong({ vans: [['Colour'], ['Red']] })[0]).toContain('The first row should be the column names');
    expect(wrong({ drivers: sheet('drivers', ['A', '0300 0000001', '', '', 'Van 1', ''], ['B', '0300 0000002', '', '', 'Van 1', '']) })[0]).toContain('already drives');
  });
  it('says the same mistake once, with how many rows have it', () => {
    const { preview } = plan(lists({ riders: sheet('riders', ...[1, 2, 3].map((n) => rider({ name: `Rider ${n}`, phone: `0300 000001${n}`, email: '', route: 'Route Z' }))) }));
    expect(preview.problems).toHaveLength(1);
    expect(preview.problems[0]).toMatchObject({ row: 2, also: [3, 4], together: true });
  });
  it('fixes a cell in place, on every row with that mistake, and adds a missing column', () => {
    const riders = [['Riders of Eagles Elite'], ...sheet('riders', rider({ route: 'Rout A' }), rider({ name: 'Rider Two', phone: '0300 0000012', email: '', route: 'Rout A' }))];
    const [problem] = plan(lists({ riders })).preview.problems;
    expect([problem.row, ...problem.also]).toEqual([3, 4]);
    expect(plan(lists({ riders: setCells('riders', riders, [problem.row!, ...problem.also], 'route', 'Route A') })).preview.problems).toEqual([]);
    const noSeats = [['Van', 'Home route'], ['Van 1', 'Route A']];
    expect(plan(lists({ vans: noSeats })).preview.questions).toHaveLength(1);
    expect(setCells('vans', noSeats, [2], 'seats', '28')).toEqual([['Van', 'Home route', 'Seats'], ['Van 1', 'Route A', '28']]);
  });
  it('says how a date like 5/1 was read', () => {
    const { preview } = plan(lists({ riders: sheet('riders', rider({ due: '5/1/2027' })) }));
    expect(preview.notes).toContain('Current riders: dates are read day first, so “5/1/2027” is 5 Jan 2027 (row 2).');
  });
  it('lets one rider have different shifts on different days', () => {
    const shifts = sheet('shifts', ['Sector A', 'Arrival', '1st shift', '8:00 AM', '8:00 AM', ''], ['Sector A', 'Arrival', '2nd shift', '10:00 AM', '10:00 AM', ''], ['Sector A', 'Departure', '1st departure', '2:00 PM', '2:00 PM', '']);
    const { preview, payload } = plan(lists({ shifts, riders: sheet('riders', rider({ days: 'Mon, Tue' }), rider({ days: 'Wed', arrival: '2' })) }));
    expect(preview.problems).toEqual([]);
    expect(payload.riders).toHaveLength(1);
    expect(payload.rides[0].days[3].arrival).toBe(payload.shifts.find((shift) => shift.time === '10:00')!.id);
  });
});

describe('importing over saved lists', () => {
  it('never erases a saved value with an empty cell', () => {
    const { preview, payload } = plan({ vans: sheet('vans', ['VAN 1', '', '', '', '']), riders: sheet('riders', rider({ gender: '', due: '', days: '', arrival: '', departure: '' })) }, after(lists()));
    expect([preview.problems, preview.questions]).toEqual([[], []]);
    expect(Object.values(payload).flat()).toEqual([]);
  });
  it('keeps fees and fee dates for the owner', () => {
    const change: Lists = { universities: sheet('universities', ['Uni One', '', '12,000']), riders: sheet('riders', rider({ due: '20 Jan 2027' })) };
    const world = after(lists());
    expect(plan(change, world, false).preview.problems.map((item) => item.column)).toEqual(['fee', 'due']);
    const owner = plan(change, world);
    expect(owner.preview.problems).toEqual([]);
    expect(owner.payload.universities[0].price).toBe(12000);
    expect(owner.payload.riders[0].fee_due).toBe('2027-01-20');
  });
  it('fills in a missing email but never swaps one', () => {
    const world = after(lists({ riders: sheet('riders', rider({ email: '' })) }));
    expect(isPlaceholderEmail(world.riders[0].email)).toBe(true);
    expect(shownEmail(world.riders[0].email)).toBe('');
    const { emails, preview } = plan({ riders: sheet('riders', rider()) }, world);
    expect(preview.problems).toEqual([]);
    expect(emails).toEqual([{ id: world.riders[0].id, from: world.riders[0].email, to: 'one@example.com' }]);
    expect(plan({ riders: sheet('riders', rider({ email: 'other@example.com' })) }, after(lists())).preview.problems[0].text).toContain('already sign in with one@example.com');
  });
  it('won’t drop a saved stop that is missing from the list', () => {
    const { preview } = plan({ routes: sheet('routes', ['Route A', '', 'Stop 1', '0', '', '']) }, after(lists()));
    expect(preview.problems[0].text).toContain('already has the stop “Stop 2”');
  });
});
