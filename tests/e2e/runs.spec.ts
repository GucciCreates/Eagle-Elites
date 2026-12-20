import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import { AIR, DAY, runWorld, uid } from './run-world';

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage: true });
};
const officeErrors = (errors: string[]) => errors.filter((error) => !/\/api\/admin\//.test(error) && !/status of 50[03]/.test(error));

test.describe('runs, from the office to the van', () => {
  test.beforeEach(async ({ context }) => signIn(context));

  test('the office makes a run, a student picks it, the driver drives it', async ({ page, context }) => {
    test.setTimeout(90_000);
    const world = runWorld();
    const errors = trackErrors(page);
    await world.serve(page, 'office');

    /* ---- the office: one morning run for two campuses, and its return */
    await page.goto('/admin/dashboard?tab=runs');
    await page.getByRole('button', { name: 'Morning run' }).click();
    const editor = page.getByRole('region', { name: 'New morning run' });
    await editor.getByLabel('Add a campus').selectOption({ label: 'Air University E-9' });
    await editor.getByLabel('Add a campus').selectOption({ label: 'NUST H-12' });
    await editor.getByLabel('Add a stop').selectOption('G-11 Markaz');
    await editor.getByLabel('Add a stop').selectOption('F-10 Markaz');
    // F-10 was only on Air University's list: saving adds it for NUST too.
    await expect(editor.getByText('New stop for NUST H-12')).toBeVisible();
    await editor.getByRole('button', { name: 'Save run' }).click();
    await expect(editor.getByText('Set a time for G-11 Markaz.')).toBeVisible();
    await editor.getByLabel('Time at G-11 Markaz').fill('07:10');
    await editor.getByRole('button', { name: 'Fill times' }).click();
    await expect(editor.getByLabel('Time at F-10 Markaz')).toHaveValue('07:18');
    await editor.getByLabel('Time at Air University E-9 (optional)').fill('07:45');
    await shot(page, 'runs-editor');
    await editor.getByRole('button', { name: 'Save run' }).click();
    await expect(page.getByText('Morning 1 saved')).toBeVisible();

    await page.getByRole('button', { name: 'Make a return run from Morning 1' }).click();
    const back = page.getByRole('region', { name: 'New return run' });
    await back.getByLabel('Time at Air University E-9').fill('15:30');
    await back.getByLabel('Time at NUST H-12').fill('15:45');
    await back.getByRole('button', { name: 'Save run' }).click();
    await expect(page.getByText('Return 1 saved')).toBeVisible();
    expect(world.state.runs.map((run) => [run.name, run.run_stops!.map((stop) => stop.kind).join()])).toEqual([
      ['Morning 1', 'stop,stop,stop,stop,campus,campus'],
      ['Return 1', 'campus,campus,stop,stop,stop,stop'],
    ]);
    await shot(page, 'runs-list');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    /* ---- the student: books by run, sees only their own stop's time */
    const phone = await context.newPage();
    const phoneErrors = trackErrors(phone);
    await phone.setViewportSize({ width: 390, height: 844 });
    await world.serve(phone, 'student');
    await phone.goto('/dashboard');
    await phone.getByRole('region', { name: "Today's ride" }).getByRole('button', { name: 'Set my timetable' }).click();
    await phone.getByRole('button', { name: 'Thursday', exact: true }).click();
    await phone.getByLabel(/^Stop/).selectOption({ label: 'F-10 Markaz' });
    await phone.getByLabel(/^Pickup/).selectOption({ label: '7:18 AM · campus 7:45 AM · Morning 1' });
    await phone.getByLabel(/^Return/).selectOption({ label: '3:30 PM · Return 1' });
    await expect(phone.getByText('Be at your stop by 7:18 AM. Reaches your campus about 7:45 AM.')).toBeVisible();
    await shot(phone, 'runs-student-pick');
    // Another stop on the same run: the run stays, the time follows.
    await phone.getByLabel(/^Stop/).selectOption({ label: 'G-11 Markaz' });
    await expect(phone.getByText(/Be at your stop by 7:10 AM/)).toBeVisible();
    // A second day starts with the same times.
    await phone.getByRole('button', { name: 'Friday', exact: true }).click();
    await expect(phone.getByRole('button', { name: /^Friday 7:10 AM, back 3:30 PM/ })).toBeVisible();
    await phone.getByRole('button', { name: 'Next', exact: true }).click();
    // The office hasn't set this university's semester, so that choice is off.
    await expect(phone.getByRole('radio', { name: /^Semester/ })).toBeDisabled();
    await phone.getByRole('radio', { name: /^Week/ }).click();
    await shot(phone, 'runs-student-how-long');
    await phone.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(phone.getByText('Thu 10 Dec to Fri 11 Dec')).toBeVisible();
    await expect(phone.getByText('Thu, Fri 7:10 AM')).toBeVisible();
    expect(world.state.picks.some((pick) => pick.student_id === 'u1')).toBe(false);
    await shot(phone, 'runs-student-confirm');
    await phone.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(phone.getByRole('status').filter({ hasText: 'Booked until Fri 11 Dec' })).toBeVisible();
    await expect(phone.getByText('Pickup · Morning 1')).toBeVisible();
    await shot(phone, 'runs-student-booked');
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0);
    const sent = world.state.log.filter((item) => item.path === 'rpc/book_rides').at(-1)!.body;
    const booked = { pickup_point_id: uid(11), morning_run_id: world.state.runs[0].id, evening_run_id: world.state.runs[1].id, morning: null, evening: null };
    expect(sent).toEqual({ p_kind: 'week', p_from: '2026-12-10', p_days: { 4: booked, 5: booked }, p_preview: false, p_replace_changed: false });

    /* ---- the office plans the day: one rider still on an old time, then vans */
    await page.goto('/admin/dashboard?tab=plan');
    const need = page.getByRole('region', { name: '1 rider needs a run' });
    await expect(need.getByText('Bilal Ahmed')).toBeVisible();
    await expect(need.getByLabel('Morning run for Bilal Ahmed')).toHaveValue(world.state.runs[0].id);
    await shot(page, 'runs-plan');
    await need.getByRole('button', { name: 'Put 1 rider on this run' }).click();
    await expect(need).toBeHidden();
    const morning = page.getByRole('article', { name: 'Morning 1' });
    await expect(morning.getByText('2 of 14 seats')).toBeVisible();
    await expect(morning.getByLabel('Van on Morning 1', { exact: true })).toHaveValue(uid(31));

    // A van can't be in two places: the return is later, so it's fine there.
    await morning.getByRole('button', { name: 'Add a van to Morning 1' }).click();
    await expect(page.getByRole('button', { name: 'Publish runs' })).toBeDisabled();
    await morning.getByLabel('Van on Morning 1', { exact: true }).last().selectOption(uid(32));
    await expect(morning.getByText('2 of 40 seats')).toBeVisible();
    await morning.getByRole('button', { name: 'Take EE-12 off Morning 1' }).click();
    await page.getByRole('button', { name: 'Publish runs' }).click();
    await expect(page.getByText(/Published 2 van trips for 2 riders/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Everything is published' })).toBeDisabled();
    await shot(page, 'runs-published');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'runs-plan-phone');

    /* ---- the next morning: student and driver */
    await page.clock.setSystemTime(new Date(`${DAY}T02:00:00Z`));
    await phone.goto('/dashboard');
    const ticket = phone.getByRole('region', { name: "Today's ride" });
    await expect(ticket.getByText('07:10 AM')).toBeVisible();
    await expect(ticket.getByText('EE-07')).toBeVisible();
    await expect(ticket.getByText('Imran Ali')).toBeVisible();
    await shot(phone, 'runs-student-home');
    const sections = phone.getByRole('navigation', { name: 'Sections' });
    await sections.getByRole('button', { name: 'Me', exact: true }).last().click();
    await expect(phone.getByRole('heading', { name: 'Your driver: Imran' })).toBeVisible();
    await sections.getByRole('button', { name: 'Home', exact: true }).last().click();

    const cab = await context.newPage();
    const cabErrors = trackErrors(cab);
    await cab.setViewportSize({ width: 378, height: 760 });
    await world.serve(cab, 'driver');
    await cab.goto('/driver/dashboard');
    const stop = cab.getByRole('region', { name: 'Current stop' });
    // Two campuses share G-11: to the driver it's one stop with both riders.
    await expect(stop.getByRole('heading', { name: 'G-11 Markaz' })).toBeVisible();
    await expect(stop.getByText('Bilal Ahmed')).toBeVisible();
    await stop.getByRole('button', { name: 'Ping Stop (Arrived)' }).click();
    await expect.poll(() => world.state.rides.filter((ride) => ride.van_arrived_at).length).toBe(2);
    await phone.clock.runFor(31_000);
    await expect(phone.getByRole('region', { name: 'Your van is at the stop' })).toBeVisible();

    // Nobody is absent, so leaving the stop is the only tap.
    await stop.getByRole('button', { name: 'Next: Air University' }).click();
    await phone.clock.runFor(31_000);
    await expect(phone.getByText('You are on board')).toBeVisible();
    await expect(stop.getByRole('heading', { name: 'Air University E-9' })).toBeVisible();
    await stop.getByRole('button', { name: 'Next: NUST' }).click();
    // Sana's morning ends at Air University, though the van still goes on to NUST.
    await expect.poll(() => world.state.events.some((event) => event.kind === 'campus' && event.route_id === AIR)).toBe(true);
    await phone.clock.runFor(31_000);
    await expect(phone.getByRole('heading', { name: "How was this morning's ride?" })).toBeVisible();
    await expect(phone.getByText('Return trip not started')).toBeVisible();
    await shot(phone, 'runs-student-return');

    expect(officeErrors(errors)).toEqual([]);
    expect(phoneErrors).toEqual([]);
    expect(cabErrors).toEqual([]);
  });

  test('a run switched off: its student is asked to pick another', async ({ page }) => {
    const world = runWorld();
    await page.setViewportSize({ width: 390, height: 844 });
    const place = (kind: 'stop' | 'campus', key: string, time: string | null, position: number) => ({ kind, position, stop_time: time, pickup_point_id: kind === 'stop' ? key : null, route_id: kind === 'campus' ? key : null, pickup_points: { name: 'G-11 Markaz' }, routes: { name: 'Air University E-9' } });
    const run = (n: number, name: string, leg: 'morning' | 'evening', time: string, active = true) => ({ id: uid(n), name, leg, weekdays: null, active, run_stops: leg === 'morning' ? [place('stop', uid(11), time, 1), place('campus', AIR, null, 2)] : [place('campus', AIR, time, 1), place('stop', uid(11), null, 2)] });
    world.state.runs = [run(901, 'Morning 1', 'morning', '07:10:00', false), run(902, 'Morning 2', 'morning', '09:30:00'), run(903, 'Return 1', 'evening', '15:30:00')];
    world.state.picks.push({ id: uid(950), student_id: 'u1', week_start: '2026-12-07', day_of_week: 'Thursday', pickup_point_id: uid(11), morning_departure: '07:10:00', evening_departure: '15:30:00', morning_run_id: uid(901), evening_run_id: uid(903) });
    await world.serve(page, 'student');
    await page.goto('/dashboard');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Book', exact: true }).last().click();
    await expect(page.getByText(/Morning 1 changed and no longer takes you from this stop/)).toBeVisible();
    await page.getByRole('button', { name: 'Change Thu 10 Dec' }).click();
    await page.getByLabel(/^Pickup/).selectOption({ label: '9:30 AM · Morning 2' });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Pickup · Morning 2')).toBeVisible();
    expect(world.state.log.at(-1)!.body).toEqual({ morning_run_id: uid(902) });
  });

  test('the van home is named in big letters, and a student who missed it gets the next one', async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const world = runWorld();
    await world.serve(page, 'student');
    const ride = { id: uid(960), leg: 'evening', status: 'booked', seat_confirmed: true, route_id: AIR, pickup_point_id: uid(11), stop_name: 'G-11 Markaz', stop_time: '10:30:00', van_arrived_at: null, dropped_at: null, run_trips: { id: uid(961), name: '1st departure', driver_id: 'u1', driver_name: 'Imran Ali', driver_contact: '03001112223', started_at: null, finished_at: null, coasters: { coaster_number: 'EE-12' } } };
    let answer: Record<string, unknown> = { moved: false, why: 'full', time: '12:20' };
    await page.route(/rest\/v1\/run_riders/, (route) => route.fulfill({ json: [ride] }));
    await page.route(/rest\/v1\/rpc\/missed_my_van/, (route) => {
      if (answer.moved) Object.assign(ride, { stop_time: '12:20:00', run_trips: { ...ride.run_trips, id: uid(962), driver_name: 'Saleem Khan', coasters: { coaster_number: 'EE-14' } } });
      return route.fulfill({ json: answer });
    });
    await page.goto('/dashboard');
    const ticket = page.getByRole('region', { name: "Today's ride" });
    await expect(ticket.getByText('Your van')).toBeVisible();
    await expect(ticket.getByText('EE-12')).toBeVisible();
    await shot(page, 'student-van');

    await page.getByRole('button', { name: 'I missed my van' }).click();
    await shot(page, 'student-missed');
    await page.getByRole('button', { name: 'It left, find me a seat' }).click();
    const full = page.getByRole('dialog', { name: 'No seat on a later van' });
    await expect(full.getByText(/The next van at 12:20 PM is full/)).toBeVisible();
    await expect(full.getByRole('link', { name: 'Call the office' })).toHaveAttribute('href', /^tel:/);
    await full.getByRole('button', { name: 'Close', exact: true }).last().click();

    answer = { moved: true, time: '12:20', van: 'EE-14', driver: 'Saleem Khan', contact: null };
    await page.getByRole('button', { name: 'I missed my van' }).click();
    await page.getByRole('button', { name: 'It left, find me a seat' }).click();
    const seat = page.getByRole('dialog', { name: 'You have a seat' });
    await expect(seat.getByText('EE-14')).toBeVisible();
    await shot(page, 'student-moved');
    await seat.getByRole('button', { name: 'Done' }).click();
    await expect(ticket.getByText('EE-14')).toBeVisible();
    await expect(page.getByRole('button', { name: 'I missed my van' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('before the database update, everything works as it did', async ({ page }) => {
    const world = runWorld();
    await world.serve(page, 'student');
    await page.route(/\/rest\/v1\/(runs|run_riders|run_trips|ride_bookings|semesters|term_breaks|rpc\/(my_missed_rides|book_rides))\b/, (route) => route.fulfill({ status: 404, json: { code: 'PGRST205', message: "Could not find the table 'public.runs' in the schema cache" } }));
    await page.goto('/dashboard');
    await page.getByRole('navigation', { name: 'Sections' }).first().getByRole('button', { name: 'Book', exact: true }).click();
    // One day at a time still works.
    await page.getByRole('button', { name: /^Thu 10 Dec:/ }).click();
    await page.getByRole('button', { name: 'Add a ride' }).click();
    await page.getByLabel(/^Pickup/).selectOption('07:10');
    await page.getByLabel(/^Return/).selectOption('16:30');
    await page.getByRole('button', { name: 'Add this ride' }).click();
    await expect(page.getByText('Thu 10 Dec added: pickup 7:10 AM, return 4:30 PM')).toBeVisible();
    expect(world.state.log.filter((item) => item.path === 'weekly_schedules').at(-1)!.body).toMatchObject({ morning_departure: '07:10', evening_departure: '16:30' });
    await page.goto('/admin/dashboard?tab=runs');
    await expect(page.getByText('The run timetable appears once the latest database update is applied.')).toBeVisible();
  });
});
