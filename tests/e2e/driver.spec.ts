import { driverDay, PLACE, serveDriverDay } from './driver-day';
import { E2E_TODAY, expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import type { Page } from '@playwright/test';

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT) return;
  for (const mode of ['day', 'dark']) {
    await page.evaluate((value) => document.querySelector('.drv')!.toggleAttribute('data-sun', value === 'day'), mode);
    await page.clock.runFor(1500);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.SHOT}/${name}-${mode}.png` });
  }
};
const sheet = (page: Page) => page.getByRole('region', { name: 'Current stop' });
const whole = (page: Page) => page.getByRole('region', { name: 'Whole shift' });
const sent = (state: Awaited<ReturnType<typeof serveDriverDay>>, kind: string) => state.events.filter((event) => event.kind === kind).length;

test.describe('driver app', () => {
  test.beforeEach(async ({ page, context }) => {
    await signIn(context);
    await page.setViewportSize({ width: 390, height: 780 });
  });

  test('a morning run: nothing to start, only the absent rider is tapped', async ({ page }) => {
    const errors = trackErrors(page);
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');

    // The shift for this time of day is simply there.
    const stop = sheet(page);
    await expect(stop.getByRole('heading', { name: 'G-10 Markaz' })).toBeVisible();
    await expect(page.getByRole('button', { name: '11:00 AM · NUST & FAST. Choose a shift' })).toBeVisible();
    await expect(stop.getByText('6 / 6 On Board')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go Live' })).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    expect(state.events).toEqual([]);

    await stop.getByRole('button', { name: 'Next Stop: G-11 Markaz' }).click();
    await expect(page.getByText('G-10 Markaz saved: 1 present')).toBeVisible();
    await expect(stop.getByRole('heading', { name: 'G-11 Markaz · Metro Pillar 42' })).toBeVisible();
    await expect(stop.getByText('Stop 2 of 4')).toBeVisible();
    await expect.poll(() => sent(state, 'on_the_way')).toBe(1);
    await expect.poll(() => state.trips[1].riders[0].status).toBe('boarded');

    await expect(page.getByRole('link', { name: /G-11.*Google Maps/ })).toHaveAttribute('href', /google\.com\/maps\/search\/\?api=1&query=33\.66/);
    await expect(stop.getByText('Skipped today')).toBeVisible();
    await expect(stop.getByRole('link', { name: 'Call Zainab Raza' })).toHaveAttribute('href', /^tel:\+92/);
    await stop.getByRole('button', { name: 'Ping Stop (Arrived)' }).click();
    await expect(stop.getByText('3 told')).toBeVisible();
    const here = state.log.filter((item) => item.path.endsWith('notify-student')).map((item) => [item.body.kind, (item.body.studentIds as string[]).length]);
    expect(here).toEqual([['next', 3], ['here', 3]]);

    // One tap marks absent, another takes it back. Nothing is saved until the van leaves.
    // Women and men ride in the same van: the tag helps with seating.
    await expect(stop.getByText('Female').first()).toBeVisible();
    await expect(stop.getByText('Male', { exact: true }).first()).toBeVisible();
    await stop.getByRole('button', { name: 'Zainab Raza: Present. Tap to mark absent' }).click();
    await expect(stop.getByText('5 / 6 On Board')).toBeVisible();
    await stop.getByRole('button', { name: 'Zainab Raza: Absent. Tap to mark present' }).click();
    await expect(stop.getByText('6 / 6 On Board')).toBeVisible();
    await stop.getByText('Zainab Raza').click();
    await expect(stop.getByText('5 / 6 On Board')).toBeVisible();
    expect(state.trips[1].riders[3].status).toBe('booked');
    await expect(stop.getByText('Skipping F-10 Markaz — 0 riding')).toBeVisible();
    await page.clock.runFor(8000);
    await shot(page, 'v3-1-stop');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    // The whole shift: past stops folded, the open one open.
    await stop.getByRole('button', { name: 'Show the whole shift' }).click();
    const list = whole(page);
    await expect(list.getByText(/6 booked/)).toContainText('6 booked · 5 Present · 1 Absent');
    await expect(list.getByRole('button', { name: /STOP 1 · G-10 Markaz.*1\/1 Present/ })).toHaveAttribute('aria-expanded', 'false');
    await expect(list.getByText('0 riding today · Auto-skipped')).toBeVisible();
    await expect(list.getByRole('group', { name: 'Today’s shifts' }).getByRole('button')).toHaveText(['07:00, done', '11:00 AM · Now', '03:30 PM']);
    await page.waitForTimeout(500);
    await shot(page, 'v3-2-manifest');
    await list.getByRole('button', { name: 'Show only this stop' }).click();

    await stop.getByRole('button', { name: 'Next Stop: F-11 Chowk' }).click();
    await expect.poll(() => state.trips[1].riders.map((rider) => rider.status)).toEqual(['boarded', 'boarded', 'boarded', 'missed', 'skipped', 'skipped', 'booked', 'booked']);
    // Nobody "kept the van waiting": riders got on when it arrived.
    expect(state.trips[1].riders[1].boarded_at).toBe(state.trips[1].riders[1].van_arrived_at);

    // The last pickup: heads are counted against the list before the van leaves.
    await stop.getByRole('button', { name: 'Next: NUST' }).click();
    const count = page.getByRole('dialog', { name: 'Count the students inside' });
    await expect(count.getByLabel('Students inside', { exact: true })).toHaveText('5');
    await count.getByRole('button', { name: 'One more' }).click();
    await expect(count.getByText(/1 more than your list/)).toBeVisible();
    await shot(page, 'v4-count');
    await count.getByRole('button', { name: 'One less' }).click();
    await count.getByRole('button', { name: '5 inside, leave' }).click();
    await expect.poll(() => state.trips[1].headcount).toBe(5);
    await expect(stop.getByRole('heading', { name: 'NUST H-12' })).toBeVisible();
    await stop.getByRole('button', { name: 'Next: FAST' }).click();
    await expect(stop.getByRole('heading', { name: 'FAST-NUCES' })).toBeVisible();
    await stop.getByRole('button', { name: 'End 11:00 AM Shift' }).click();
    await expect(page.getByText('11:00 AM shift saved: 5 present, 1 absent')).toBeVisible();
    // Straight to the next one.
    await expect(stop.getByRole('heading', { name: 'NUST H-12 Boarding' })).toBeVisible();

    await expect.poll(() => state.events.map((event) => [event.kind, event.route_id])).toEqual([['on_the_way', null], ['campus', PLACE.nust], ['arrived', null]]);
    expect(state.trips[1].riders.map((rider) => rider.status)).toEqual(['boarded', 'boarded', 'boarded', 'missed', 'skipped', 'skipped', 'boarded', 'boarded']);
    expect(errors).toEqual([]);
  });

  test('ending early saves everyone, after one question; a past stop is fixed in one tap', async ({ page }) => {
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    const stop = sheet(page);
    await stop.getByRole('button', { name: 'Show the whole shift' }).click();
    const list = whole(page);

    // A stop that isn't reached yet can be opened, and its absent rider tapped.
    await list.getByRole('button', { name: /STOP 4 · F-11 Chowk/ }).click();
    await list.getByRole('button', { name: 'Omar Farooq: Present. Tap to mark absent' }).click();
    await list.getByRole('button', { name: 'End 11:00 AM Shift' }).click();
    const ask = page.getByRole('dialog', { name: 'End the shift now?' });
    await expect(ask.getByText(/2 stops are still ahead. 4 riders/)).toBeVisible();
    await ask.getByRole('button', { name: 'End and save' }).click();
    await expect.poll(() => state.trips[1].riders.map((rider) => rider.status)).toEqual(['boarded', 'boarded', 'boarded', 'boarded', 'skipped', 'skipped', 'boarded', 'missed']);
    await expect.poll(() => state.events.map((event) => event.kind)).toEqual(['on_the_way', 'campus', 'arrived']);

    // This morning's first shift: the one marked absent was there after all.
    await stop.getByRole('button', { name: 'Show the whole shift' }).click();
    await list.getByRole('button', { name: /^07:00/ }).click();
    await list.getByRole('button', { name: /STOP 1.*2\/3 Present/ }).click();
    await list.getByRole('button', { name: 'Ali Haider: Absent. Tap to mark present' }).click();
    await expect.poll(() => state.trips[0].riders[2].status).toBe('boarded');
    await expect(list.getByRole('button', { name: /End/ })).toHaveCount(0);
  });

  test('leaving a stop can be undone, with its absent rider', async ({ page }) => {
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    const stop = sheet(page);
    await stop.getByRole('button', { name: /Bilal Shah: Present/ }).click();
    // The van is early: the rider still has time.
    await expect(stop.getByText(/still has until/)).toHaveCount(0);
    await stop.getByRole('button', { name: 'Next Stop: G-11 Markaz' }).click();
    await expect.poll(() => state.trips[1].riders[0].status).toBe('missed');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(stop.getByRole('heading', { name: 'G-10 Markaz' })).toBeVisible();
    await expect(stop.getByRole('button', { name: /Bilal Shah: Absent/ })).toBeVisible();
    await expect.poll(() => state.trips[1].riders[0].status).toBe('booked');
  });

  test('no signal: taps are kept, survive a reload and go out later with their own time', async ({ page }) => {
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    const stop = sheet(page);
    await expect(stop.getByRole('heading', { name: 'G-10 Markaz' })).toBeVisible();
    state.offline = true;
    await stop.getByRole('button', { name: 'Next Stop: G-11 Markaz' }).click();
    await stop.getByRole('button', { name: /Zainab Raza: Present/ }).click();
    expect(state.trips[1].riders[0].status).toBe('booked');

    await page.reload();
    // The absent tap that nobody was told about yet is still there too.
    await expect(stop.getByRole('button', { name: /Zainab Raza: Absent/ })).toBeVisible();
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByText('2 taps waiting to send')).toBeVisible();
    await page.getByRole('button', { name: 'Close menu' }).click();
    await stop.getByRole('button', { name: 'Next Stop: F-11 Chowk' }).click();
    await page.clock.runFor(5 * 60_000);
    state.offline = false;
    await page.clock.runFor(20_000);
    await expect.poll(() => state.trips[1].riders.slice(0, 4).map((rider) => rider.status)).toEqual(['boarded', 'boarded', 'boarded', 'missed']);
    expect(Date.parse(state.trips[1].riders[0].boarded_at!)).toBeLessThan(Date.parse('2026-12-09T06:02:00Z'));
    // Signal back in the middle of a send: the trip update goes with the next try, 15 seconds later.
    await expect.poll(async () => {
      if (!sent(state, 'on_the_way')) await page.clock.runFor(15_000);
      return sent(state, 'on_the_way');
    }).toBe(1);
    // Nobody is told "you're next" five minutes late.
    expect(state.log.filter((item) => item.path.endsWith('notify-student'))).toEqual([]);
  });

  test('a return run in daylight: the gate, then nothing to tap until the end', async ({ page }) => {
    const errors = trackErrors(page);
    const trips = driverDay();
    trips[1].started_at = '2026-12-09T05:00:00Z';
    trips[1].finished_at = '2026-12-09T05:50:00Z';
    trips[2].starts_at = '11:30:00';
    const state = await serveDriverDay(page, trips);
    await page.goto('/driver/dashboard');
    const gate = sheet(page);
    await expect(gate.getByRole('heading', { name: 'NUST H-12 Boarding' })).toBeVisible();
    await expect(gate.getByText('All Present by default · Tap no-shows only')).toBeVisible();
    await expect(gate.getByText(/Drop loop:/)).toContainText('Drop loop: F-11 Chowk (2) → G-11 Markaz (1)');
    await page.getByRole('button', { name: 'Go Live' }).click();
    await expect(page.getByRole('button', { name: 'Live', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await gate.getByRole('button', { name: 'Omar Farooq: Present. Tap to mark absent' }).click();
    await expect(gate.getByText('2 / 3 On Board')).toBeVisible();
    await expect(gate.getByText(/Drop loop:/)).toContainText('Drop loop: F-11 Chowk (2)');
    await page.clock.runFor(8000);
    await shot(page, 'v3-3-return');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await gate.getByRole('button', { name: 'End Return Shift & Sync' }).click();
    // One more inside than on the list: the driver checks the names, then goes.
    const count = page.getByRole('dialog', { name: 'Count the students inside' });
    await count.getByRole('button', { name: 'One more' }).click();
    await count.getByRole('button', { name: 'Check the names' }).click();
    await expect(whole(page)).toBeVisible();
    await whole(page).getByRole('button', { name: 'End Return Shift & Sync' }).click();
    await count.getByRole('button', { name: '2 inside, leave' }).click();
    await expect(page.getByText('11:30 AM shift saved: 2 present, 1 absent')).toBeVisible();
    await expect(gate.getByRole('heading', { name: 'Shift complete' })).toBeVisible();
    await expect.poll(() => state.events.map((event) => event.kind)).toEqual(['on_the_way', 'campus', 'arrived']);
    expect(state.trips[2].riders.map((rider) => rider.status)).toEqual(['boarded', 'boarded', 'missed']);
    expect(errors).toEqual([]);
  });

  test('the van leaving a stop saves it by itself, and Live can be turned off', async ({ page, context }) => {
    const state = await serveDriverDay(page);
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 33.6785, longitude: 73.0155 });
    await page.route(/rest\/v1\/van_locations/, (route) => {
      state.log.push({ path: `van:${route.request().method()}`, body: {} });
      return route.fulfill({ status: 201, body: '' });
    });
    await page.goto('/driver/dashboard');
    const stop = sheet(page);
    // Standing still starts nothing.
    await expect(stop.getByRole('heading', { name: 'G-10 Markaz' })).toBeVisible();
    expect(state.events).toEqual([]);
    await page.getByRole('button', { name: 'Go Live' }).click();
    await expect.poll(() => state.log.some((item) => item.path === 'van:POST')).toBe(true);
    await context.setGeolocation({ latitude: 33.6789, longitude: 73.0152 });
    await page.waitForTimeout(300);
    await context.setGeolocation({ latitude: 33.6735, longitude: 73.006 });
    await expect(page.getByText('G-10 Markaz saved: 1 present')).toBeVisible();
    await expect(stop.getByRole('heading', { name: /G-11 Markaz/ })).toBeVisible();
    await expect.poll(() => state.trips[1].riders[0].status).toBe('boarded');

    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await expect.poll(() => state.log.some((item) => item.path === 'van:DELETE')).toBe(true);
    await expect(page.getByRole('button', { name: 'Go Live' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('a later shift can be looked at; starting it by mistake takes a yes', async ({ page }) => {
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: /Choose a shift/ }).click();
    await whole(page).getByRole('button', { name: '03:30 PM' }).click();
    await page.getByRole('button', { name: 'Go Live' }).click();
    await page.getByRole('dialog', { name: 'Start the 03:30 PM shift now?' }).getByRole('button', { name: 'Go back' }).click();
    expect(state.events).toEqual([]);
  });

  test('bad brakes hold the van until the office clears it; no check at all holds nothing', async ({ page }) => {
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    await expect(sheet(page).getByRole('button', { name: /Next Stop/ })).toBeEnabled();
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Report mechanical issue' }).click();
    const broken = page.getByRole('dialog', { name: 'What is broken?' });
    await broken.getByRole('button', { name: 'Brakes' }).click();
    await broken.getByRole('button', { name: 'Tell the office' }).click();
    await expect(page.getByText('Van on hold: Brakes')).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: /Next Stop/ })).toBeDisabled();
    await page.clock.runFor(8000);
    await shot(page, 'v3-held');
    state.clear();
    await page.clock.runFor(61_000);
    await expect(sheet(page).getByRole('button', { name: /Next Stop/ })).toBeEnabled();
  });

  test('a student who isn’t on the list is sent to their own van, never added', async ({ page }) => {
    const errors = trackErrors(page);
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    await sheet(page).getByRole('button', { name: 'Not on list?' }).click();
    const form = page.getByRole('dialog', { name: 'Find their van' });
    await form.getByLabel('Student’s name').fill('Dani');
    await page.clock.runFor(500);
    const row = (name: string) => form.getByRole('listitem').filter({ hasText: name });
    await expect(row('Daniyal Afridi').getByText('EE-07')).toBeVisible();
    await expect(row('Daniyal Afridi').getByRole('button')).toHaveCount(0);
    await expect(row('Dania Noor').getByText(/No ride booked for this trip/)).toBeVisible();
    await shot(page, 'v4-find');
    // On this van's own list, had said no, and came after all.
    await row('Danish Rauf').getByRole('button', { name: 'They came' }).click();
    await expect(page.getByText('Danish is on board. The office can see it')).toBeVisible();
    await expect(sheet(page).getByText('Came after all')).toBeVisible();
    expect(state.log.find((item) => item.path === 'rpc/add_walk_on')?.body).toMatchObject({ p_point: null });
    await sheet(page).getByRole('button', { name: 'Undo Danish Rauf' }).click();
    await expect(sheet(page).getByText('Danish Rauf')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the menu: van check in one tap, the screen, fuel, leave and tomorrow', async ({ page }) => {
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: 'Menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu.getByText('Coaster EE-12 · 28 seats')).toBeVisible();
    await expect(menu.getByText('All ticks synced · Offline ready')).toBeVisible();
    await expect(menu.getByRole('img', { name: 'Eagles Elite' })).toHaveAttribute('src', '/brand/logo.png');
    await expect(menu.getByText('2 shifts · 9 riders')).toBeVisible();
    const check = menu.getByRole('switch', { name: 'Morning Van Check' });
    await expect(check).toHaveAttribute('aria-checked', 'false');
    await check.click();
    await expect(check).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => state.log.some((item) => item.path === 'vehicle_checks' && item.body.brakes_ok === true)).toBe(true);
    await menu.getByRole('button', { name: 'Dark' }).click();
    await expect(page.locator('.drv')).not.toHaveAttribute('data-sun', /.*/);
    await menu.getByRole('button', { name: 'Sun' }).click();
    await expect(page.locator('.drv')).toHaveAttribute('data-sun', /.*/);
    await page.clock.runFor(8000);
    await page.waitForTimeout(400);
    await shot(page, 'v3-4-menu');
    const width = (await menu.boundingBox())!.width;
    expect(Math.round((width / 390) * 100)).toBe(82);

    await menu.getByRole('button', { name: /Log Fuel/ }).click();
    await expect(page.getByRole('dialog', { name: 'Add fuel' }).getByLabel('Amount (PKR)')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Menu' }).click();
    await menu.getByRole('button', { name: /Request Leave/ }).click();
    await expect(page.getByRole('dialog', { name: 'Ask for a day off' }).getByRole('button', { name: 'Send request' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Menu' }).click();
    await menu.getByRole('button', { name: /Tomorrow’s Shifts/ }).click();
    await expect(page.getByRole('dialog', { name: /Tomorrow/ }).getByText('Return 1')).toBeVisible();
  });

  test('a day without runs still works, from the older daily list', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 33.7, longitude: 72.84 });
    await page.clock.setSystemTime(new Date('2026-12-09T02:05:00Z'));
    await page.route(/rpc\/driver_day/, (route) => route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Could not find the function public.driver_day(p_date) in the schema cache' } }));
    // The shared fake backend doesn't store writes; the app reads these back.
    const events: Record<string, unknown>[] = [];
    await page.route(/\/api\/driver\/trip-status/, async (route) => {
      const response = await route.fetch();
      const body = route.request().postDataJSON();
      if (response.ok() && body.kind !== 'problem') events.push({ leg: body.leg, kind: body.kind, created_at: body.at, trip_id: null, route_id: null });
      return route.fulfill({ response });
    });
    await page.route(/rest\/v1\/trip_events/, (route) => route.fulfill({ json: events }));
    await page.goto('/driver/dashboard');

    // Ayesha is already marked, so Saddar (Bilal) is first, with a call button.
    const stop = sheet(page);
    await expect(stop.getByRole('heading', { name: 'Saddar' })).toBeVisible();
    await expect(stop.getByRole('link', { name: 'Call Bilal Ahmed' })).toHaveAttribute('href', 'tel:+923001234561');
    await expect(stop.getByRole('button', { name: /Not on list/i })).toHaveCount(0);
    const position = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/van_locations'));
    await page.getByRole('button', { name: 'Go Live' }).click();
    expect((await position).postDataJSON()).toMatchObject({ leg: 'morning', latitude: 33.7, longitude: 72.84 });

    const saved = page.waitForRequest((request) => request.method() === 'PATCH' && request.url().includes('/rest/v1/daily_assignments'));
    await stop.getByRole('button', { name: /^(Next|Done)/ }).click();
    expect((await saved).postDataJSON()).toMatchObject({ attendance_status: 'present' });
    expect((await saved).url()).toContain(E2E_TODAY);

    const report = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/incidents'));
    await page.getByRole('button', { name: 'Report a delay or problem' }).click();
    await page.getByRole('button', { name: 'Van problem' }).click();
    expect((await report).postDataJSON()).toMatchObject({ kind: 'breakdown' });
  });

  test('the office clears a van held for bad brakes', async ({ page }) => {
    const row = { driver_id: 'd1', coaster_id: null, notes: null, all_ok: false, fuel_ok: true, tyres_ok: true, lights_ok: true, brakes_ok: false, mirrors_horn_ok: true, cleared_at: null as string | null };
    await page.route(/rest\/v1\/vehicle_checks/, (route) => {
      if (route.request().method() === 'PATCH') {
        Object.assign(row, route.request().postDataJSON());
        return route.fulfill({ json: [{ driver_id: 'd1' }] });
      }
      return route.fulfill({ json: [row] });
    });
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto('/admin/dashboard');
    await expect(page.getByText(/Van on hold/)).toBeVisible();
    await page.getByRole('button', { name: 'Fixed, clear the van' }).click();
    await expect(page.getByText(/Van on hold/)).toHaveCount(0);
    expect(row.cleared_at).toBeTruthy();
  });
});
