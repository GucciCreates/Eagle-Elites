import { driverDay, PLACE, serveDriverDay } from './driver-day';
import { E2E_TODAY, expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import type { Page } from '@playwright/test';

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT) return;
  const old = page.viewportSize()!;
  await page.setViewportSize({ width: old.width, height: 1180 });
  for (const mode of ['day', 'dark']) {
    await page.evaluate((value) => document.querySelector('.drv')!.toggleAttribute('data-sun', value === 'day'), mode);
    await page.clock.runFor(1500);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.SHOT}/${name}-${mode}.png` });
  }
  await page.setViewportSize(old);
};
const stopCard = (page: Page) => page.getByRole('region', { name: 'Current stop' });
const tab = (page: Page, name: string | RegExp) => page.getByRole('navigation', { name: 'Driver sections' }).getByRole('button', { name }).click();

test.describe('driver app', () => {
  test.beforeEach(async ({ page, context }) => {
    await signIn(context);
    await page.setViewportSize({ width: 378, height: 720 });
  });

  test('a morning run: check, stops, empty stop, two campuses', async ({ page }) => {
    const errors = trackErrors(page);
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    await expect(page.getByText(/3 shifts today/)).toBeVisible();
    await expect(page.getByText(/Completed · 2\/3 boarded · Arrived 07:48 AM/)).toBeVisible();
    await expect(page.getByText(/1 auto-skipped: F-10 Markaz/)).toBeVisible();

    // One tap checks the van; only then can the shift start.
    await expect(page.getByRole('button', { name: /^START/ })).toHaveCount(0);
    await page.getByRole('button', { name: /tap if all OK/ }).click();
    await expect(page.getByText('Van check: All OK')).toBeVisible();
    await page.clock.runFor(7000);
    await shot(page, 'v2-shifts');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'START 11:00 AM SHIFT' }).click();

    const card = stopCard(page);
    await expect(card.getByRole('heading', { name: 'G-10 Markaz' })).toBeVisible();
    await card.getByRole('button', { name: 'Board Bilal Shah' }).click();
    await expect(page.getByText('Bilal boarded. Next: G-11 Markaz')).toBeVisible();

    // Second stop: tell everyone, board the confirmed ones together.
    await expect(card.getByRole('heading', { name: /G-11 Markaz/ })).toBeVisible();
    await expect(card.getByRole('link', { name: /Google Maps/ })).toHaveAttribute('href', /google\.com\/maps\/search\/\?api=1&query=33\.66/);
    await expect(card.getByText('Skipped today · not coming')).toBeVisible();
    await card.getByRole('button', { name: 'Arrived at stop' }).click();
    await expect(card.getByRole('timer')).toContainText('3 told');
    const here = state.log.filter((item) => item.path.endsWith('notify-student')).map((item) => [item.body.kind, (item.body.studentIds as string[]).length]);
    expect(here).toEqual([['next', 3], ['here', 3]]);
    await shot(page, 'v2-stop');
    await card.getByRole('button', { name: 'Board all 2 confirmed' }).click();

    // "No" opens only when the wait is over; before that a student can only have told the driver.
    await expect(card.getByRole('button', { name: 'Zainab Raza told me they are not coming' })).toBeVisible();
    await page.clock.runFor(4 * 60_000);
    await expect(card.getByText(/Wait is over/)).toBeVisible();
    await card.getByRole('button', { name: 'Zainab Raza is not here' }).click();

    // F-10 is driven past.
    await expect(card.getByRole('heading', { name: 'F-11 Chowk' })).toBeVisible();
    await card.getByRole('button', { name: 'Board all 2 confirmed' }).click();
    await expect(card.getByRole('heading', { name: 'Drive to NUST H-12' })).toBeVisible();
    await card.getByRole('button', { name: 'WE ARRIVED' }).click();
    await expect(card.getByRole('heading', { name: 'Drive to FAST-NUCES' })).toBeVisible();
    await card.getByRole('button', { name: 'WE ARRIVED' }).click();
    await expect(page.getByText(/Completed · 5\/6 boarded/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'START 03:30 PM SHIFT' })).toBeVisible();

    expect(state.events.map((event) => [event.kind, event.route_id])).toEqual([['on_the_way', null], ['campus', PLACE.nust], ['arrived', null]]);
    expect(state.trips[1].riders.map((rider) => rider.status)).toEqual(['boarded', 'boarded', 'boarded', 'missed', 'skipped', 'skipped', 'boarded', 'boarded']);
    expect(errors).toEqual([]);
  });

  test('the empty stop says do not stop, and a tick can be undone', async ({ page }) => {
    const state = await serveDriverDay(page);
    state.trips[1].started_at = '2026-12-09T05:50:00Z';
    await page.goto('/driver/dashboard');
    const card = stopCard(page);
    await expect(page.getByText('0 RIDING TODAY · DO NOT STOP')).toBeVisible();
    await card.getByRole('button', { name: 'Board Bilal Shah' }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await expect(card.getByRole('heading', { name: 'G-10 Markaz' })).toBeVisible();
    await expect.poll(() => state.trips[1].riders[0].status).toBe('booked');
  });

  test('no signal: ticks are kept, shown, survive a reload and go out later with their own time', async ({ page }) => {
    const state = await serveDriverDay(page);
    state.trips[1].started_at = '2026-12-09T05:50:00Z';
    await page.goto('/driver/dashboard');
    const card = stopCard(page);
    await expect(card.getByRole('heading', { name: 'G-10 Markaz' })).toBeVisible();
    state.offline = true;
    await card.getByRole('button', { name: 'Board Bilal Shah' }).click();
    await expect(card.getByRole('heading', { name: /G-11 Markaz/ })).toBeVisible();
    await card.getByRole('button', { name: 'Arrived at stop' }).click();
    await card.getByRole('button', { name: 'Board Ayesha Khan' }).click();
    await expect(page.getByText('3 to send')).toBeVisible();
    expect(state.trips[1].riders[0].status).toBe('booked');

    await page.reload();
    await expect(card.getByRole('button', { name: 'Undo Ayesha: Boarded' })).toBeVisible();
    await page.clock.runFor(5 * 60_000);
    state.offline = false;
    await page.clock.runFor(20_000);
    await expect(page.getByText(/to send/)).toHaveCount(0);
    const bilal = state.trips[1].riders[0];
    expect(bilal.status).toBe('boarded');
    expect(Date.parse(bilal.boarded_at!)).toBeLessThan(Date.parse('2026-12-09T06:02:00Z'));
    // Nobody is told "the van is here" five minutes late.
    expect(state.log.filter((item) => item.path.endsWith('notify-student'))).toEqual([]);
  });

  test('a return run in daylight: gate, then drop-offs', async ({ page }) => {
    const errors = trackErrors(page);
    const trips = driverDay();
    trips[1].started_at = '2026-12-09T05:00:00Z';
    trips[1].finished_at = '2026-12-09T05:50:00Z';
    const state = await serveDriverDay(page, trips);
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: 'VAN IS OK' }).click();
    await page.getByRole('button', { name: 'START 03:30 PM SHIFT' }).click();
    const card = stopCard(page);
    await expect(card.getByRole('heading', { name: 'NUST H-12' })).toBeVisible();
    await card.getByRole('button', { name: 'Arrived at gate' }).click();
    await card.getByRole('button', { name: 'Board all 2 confirmed' }).click();
    // The van is early, so nobody can be marked "No" before 3:30.
    await expect(card.getByRole('button', { name: 'DEPART CAMPUS GATE' })).toBeDisabled();
    await shot(page, 'v2-gate');
    await card.getByRole('button', { name: 'Omar Farooq told me they are not coming' }).click();
    await card.getByRole('button', { name: 'DEPART CAMPUS GATE' }).click();

    await expect(card.getByRole('heading', { name: '2 students getting off here' })).toBeVisible();
    await expect(page.getByText('0 GETTING OFF · DRIVE PAST').first()).toBeVisible();
    await page.clock.runFor(7000);
    await shot(page, 'v2-drop');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await card.getByRole('button', { name: 'Sara Malik got off' }).click();
    await card.getByRole('button', { name: /Dropped Bilal at F-11 Chowk/i }).click();
    await page.getByRole('button', { name: 'FINISH THIS SHIFT' }).click();
    await expect(page.getByText(/Completed · 2\/2 boarded · Finished/)).toBeVisible();
    expect(state.trips[2].riders.map((rider) => [rider.status, Boolean(rider.dropped_at)])).toEqual([['boarded', true], ['boarded', true], ['told', false]]);
    expect(errors).toEqual([]);
  });

  test('bad brakes hold the van until the office clears it', async ({ page }) => {
    const state = await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: /Report\s*defect/ }).click();
    const sheet = page.getByRole('dialog', { name: 'What is broken?' });
    await sheet.getByRole('button', { name: 'Brakes' }).click();
    await shot(page, 'v2-defect');
    await sheet.getByRole('button', { name: 'Tell the office' }).click();
    await expect(page.getByText('Van on hold: Brakes')).toBeVisible();
    await expect(page.getByRole('button', { name: 'START 11:00 AM SHIFT' })).toBeDisabled();
    await page.clock.runFor(8000);
    await shot(page, 'v2-held');
    state.clear();
    await page.clock.runFor(61_000);
    await expect(page.getByRole('button', { name: 'START 11:00 AM SHIFT' })).toBeEnabled();
  });

  test('Van & Logs: fix a tick, add and remove a walk-on', async ({ page }) => {
    const errors = trackErrors(page);
    const state = await serveDriverDay(page);
    state.trips[1].started_at = '2026-12-09T05:50:00Z';
    await page.goto('/driver/dashboard');
    await tab(page, /Van & Logs/);
    await page.getByRole('group', { name: 'Which shift' }).getByRole('button', { name: '07:00 AM' }).click();
    await page.getByRole('button', { name: 'Switch Ali Haider to boarded' }).click();
    await expect.poll(() => state.trips[0].riders[2].status).toBe('boarded');

    await tab(page, /Active Run/);
    await stopCard(page).getByRole('button', { name: 'Add walk-on student' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add walk-on' });
    await sheet.getByLabel('Student’s name').fill('dani');
    await page.clock.runFor(500);
    await shot(page, 'v2-walkon');
    await sheet.getByRole('button', { name: /Daniyal Afridi/ }).click();
    await expect(page.getByText('Daniyal is on board. The office can see it')).toBeVisible();
    await tab(page, /Van & Logs/);
    await page.getByRole('group', { name: 'Which shift' }).getByRole('button', { name: '11:00 AM' }).click();
    await page.clock.runFor(7000);
    await shot(page, 'v2-logs');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Remove Daniyal Afridi' }).click();
    await expect(page.getByText('Daniyal Afridi')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a day without runs still works, from the older daily list', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 33.7, longitude: 72.84 });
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
    let check: unknown = null;
    await page.route(/rest\/v1\/vehicle_checks/, (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: check });
      check = route.request().postDataJSON();
      return route.fulfill({ status: 201, body: '' });
    });
    await page.goto('/driver/dashboard');
    await expect(page.getByText(/2 shifts today/)).toBeVisible();
    await page.getByRole('button', { name: 'VAN IS OK' }).click();
    const position = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/van_locations'));
    await page.getByRole('button', { name: 'START 07:10 AM SHIFT' }).click();
    expect((await position).postDataJSON()).toMatchObject({ leg: 'morning', latitude: 33.7, longitude: 72.84 });

    // Ayesha is already marked, so Saddar (Bilal) is first, with a call button.
    const card = stopCard(page);
    await expect(card.getByRole('heading', { name: 'Saddar' })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Call Bilal Ahmed' })).toHaveAttribute('href', 'tel:+923001234561');
    await expect(card.getByRole('button', { name: /walk-on/i })).toHaveCount(0);
    const saved = page.waitForRequest((request) => request.method() === 'PATCH' && request.url().includes('/rest/v1/daily_assignments'));
    await card.getByRole('button', { name: 'Board Bilal Ahmed' }).click();
    expect((await saved).postDataJSON()).toMatchObject({ attendance_status: 'present' });
    expect((await saved).url()).toContain(E2E_TODAY);

    const report = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/incidents'));
    await page.getByRole('button', { name: 'Delay' }).click();
    await page.getByRole('button', { name: 'Van problem' }).click();
    expect((await report).postDataJSON()).toMatchObject({ kind: 'breakdown' });
  });

  test('fuel, day off and tomorrow open from Van & Logs', async ({ page }) => {
    await serveDriverDay(page);
    await page.goto('/driver/dashboard');
    await tab(page, /Van & Logs/);
    await page.getByRole('button', { name: /Log fuel/ }).click();
    await expect(page.getByRole('dialog', { name: 'Add fuel' }).getByLabel('Amount (PKR)')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Request leave/ }).click();
    await expect(page.getByRole('dialog', { name: 'Ask for a day off' }).getByRole('button', { name: 'Send request' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Tomorrow’s shifts/ }).click();
    await expect(page.getByRole('dialog', { name: /Tomorrow/ }).getByText('Return 1')).toBeVisible();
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
