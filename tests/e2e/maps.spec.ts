import type { Page } from '@playwright/test';
import { E2E_NOW, expect, test } from './fixtures';
import { serveDriverDay } from './driver-day';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import { AIR, runWorld, uid } from './run-world';

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
};
const ago = (seconds: number) => new Date(Date.parse(E2E_NOW) - seconds * 1000).toISOString();
/** What the browser itself logs when the test cuts a request off. */
const own = (errors: string[]) => errors.filter((error) => !/Failed to load resource|\/api\/admin\//.test(error));

/** A stand-in for Google Maps: just enough to draw our pins, and it counts the maps opened (each one is billed). */
const GOOGLE = `(() => {
  window.__maps = 0;
  class Map {
    constructor(el) { window.__maps += 1; this.el = el; this.on = {}; this.zoom = 12; this.box = { north: 33.8, south: 33.5, east: 73.2, west: 72.7 };
      el.style.background = '#e6ecdf'; this.pane = document.createElement('div'); this.pane.style.cssText = 'position:absolute;inset:0'; el.append(this.pane); this.overlays = new Set();
      setTimeout(() => (this.on.tilesloaded || []).forEach((run) => run()), 50); }
    addListener(name, run) { (this.on[name] ||= []).push(run); return { remove: () => { this.on[name] = this.on[name].filter((item) => item !== run); } }; }
    fitBounds(box) { if (![box.north, box.south, box.east, box.west].every(Number.isFinite)) throw new Error('bad box'); this.box = box; window.__fits = (window.__fits || 0) + 1; this.redraw(); }
    panTo(at) { window.__panned = at; }
    getZoom() { return this.zoom; } setZoom(zoom) { this.zoom = zoom; } setOptions() {}
    redraw() { this.overlays.forEach((item) => item.draw()); }
  }
  class OverlayView {
    setMap(map) { if (map) { this.map = map; map.overlays.add(this); this.onAdd(); this.draw(); } else { this.map.overlays.delete(this); this.onRemove(); } }
    getPanes() { return { overlayMouseTarget: this.map.pane }; }
    getProjection() { const b = this.map.box; const el = this.map.el; return { fromLatLngToDivPixel: (at) => ({
      x: 48 + ((at.lng - b.west) / (b.east - b.west)) * (el.clientWidth - 96), y: 48 + ((b.north - at.lat) / (b.north - b.south)) * (el.clientHeight - 96) }) }; }
  }
  class LatLng { constructor(lat, lng) { if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('bad place'); this.lat = lat; this.lng = lng; } }
  window.google = { maps: { importLibrary: async (name) => (name === 'core' ? { LatLng } : { Map, OverlayView, TrafficLayer: class { setMap() {} } }) } };
  window.__eeMapsReady();
})()`;
/** Google calls the page when it refuses a key, but only paints a box when billing has lapsed. */
const AFTER = {
  works: '',
  refused: ';window.gm_authFailure();',
  unpaid: `;setTimeout(() => { const box = document.createElement('div'); box.innerHTML = '<button class="dismissButton">OK</button>'; document.querySelector('[data-map] [role=region] > div').append(box); }, 1500);`,
};
const google = (page: Page, answer: 'works' | 'refused' | 'unpaid' | 'unreachable' = 'works') =>
  page.route(/maps\.googleapis\.com/, (route) =>
    answer === 'unreachable' ? route.abort('internetdisconnected') : route.fulfill({ contentType: 'text/javascript', body: GOOGLE + AFTER[answer] }),
  );

type Place = { driver_id: string; latitude: number; longitude: number; speed_kmh: number; updated_at: string };
/** Where the van is, as the database would answer. `down` cuts the signal. */
async function vanAt(page: Page, first: Place) {
  const van = { row: first as Place | null, down: false, asked: 0 };
  await page.route(/rest\/v1\/van_locations/, (route) => {
    van.asked += 1;
    if (van.down) return route.abort('internetdisconnected');
    const single = (route.request().headers().accept ?? '').includes('pgrst.object');
    return route.fulfill({ json: single ? van.row : van.row ? [van.row] : [] });
  });
  return van;
}

/** A rider whose morning van has left and is on its way to G-11. */
async function rider(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await runWorld().serve(page, 'student');
  const trip = { id: uid(961), name: 'Morning 2', starts_at: '11:05:00', started_at: ago(300), finished_at: null, driver_id: uid(41), driver_name: 'Imran Ali', driver_contact: '03001112223', coasters: { coaster_number: 'EE-12' } };
  const ride = { id: uid(960), leg: 'morning', status: 'booked', seat_confirmed: true, route_id: AIR, pickup_point_id: uid(11), stop_name: 'G-11 Markaz', stop_time: '11:12:00', van_arrived_at: null, dropped_at: null, run_trips: trip };
  await page.route(/rest\/v1\/run_riders/, (route) => route.fulfill({ json: [ride] }));
  await page.route(/rest\/v1\/pickup_points\?.*latitude/, (route) => route.fulfill({ json: { latitude: 33.669, longitude: 72.998 } }));
  await page.route(/rest\/v1\/trip_events/, (route) => route.fulfill({ json: [{ leg: 'morning', kind: 'on_the_way', problem_type: null, created_at: ago(300), resolved_at: null, trip_id: trip.id, route_id: null }] }));
  return vanAt(page, { driver_id: uid(41), latitude: 33.6852, longitude: 73.0215, speed_kmh: 28, updated_at: ago(5) });
}
const card = (page: Page) => page.getByRole('region', { name: 'Where’s my van' });
const onGoogle = (page: Page) => card(page).getByRole('region', { name: 'Google map showing your van and your stop' });
const drawing = (page: Page) => card(page).getByRole('img', { name: /Route sketch/ });

test.describe('the live maps', () => {
  test.beforeEach(async ({ context }) => signIn(context));

  test('a rider sees the van on Google Maps, and it moves without a new map', async ({ page }) => {
    const errors = trackErrors(page);
    await google(page);
    const van = await rider(page);
    await page.goto('/dashboard');
    await expect(onGoogle(page).getByRole('img', { name: 'Your van, EE-12' })).toBeVisible();
    await expect(onGoogle(page).getByRole('img', { name: 'Your stop, G-11 Markaz' })).toBeVisible();
    await expect(drawing(page)).toHaveCount(0);
    await shot(page, 'maps-student');
    const pin = onGoogle(page).getByRole('img', { name: 'Your van, EE-12' });
    const before = await pin.evaluate((element) => (element as HTMLElement).style.transform);
    van.row = { ...van.row!, latitude: 33.6752, longitude: 73.0092 };
    await page.clock.runFor(16_000);
    await expect.poll(() => pin.evaluate((element) => (element as HTMLElement).style.transform)).not.toBe(before);

    // To the drawing and back, and through another page: still the one map.
    await card(page).getByRole('button', { name: 'Route view' }).click();
    await expect(drawing(page)).toBeVisible();
    await card(page).getByRole('button', { name: 'Google map' }).click();
    await expect(pin).toBeVisible();
    const sections = page.getByRole('navigation', { name: 'Sections' });
    await sections.getByRole('button', { name: 'Me', exact: true }).last().click();
    await sections.getByRole('button', { name: 'Home', exact: true }).last().click();
    await expect(pin).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __maps: number }).__maps)).toBe(1);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('a lost signal keeps the van on the map and says how old it is', async ({ page }) => {
    const errors = trackErrors(page);
    await google(page);
    const van = await rider(page);
    await page.goto('/dashboard');
    const pin = onGoogle(page).getByRole('img', { name: 'Your van, EE-12' });
    await expect(pin).toBeVisible();
    van.down = true;
    const asked = van.asked;
    await page.clock.runFor(4 * 60_000);
    expect(van.asked).toBeGreaterThan(asked + 5);
    await expect(pin).toBeVisible();
    await expect(card(page).getByText(/last seen \d min ago/)).toBeVisible();
    // The trip is over or the driver stopped sharing: that is an answer, and the van goes.
    van.down = false;
    van.row = null;
    await page.clock.runFor(16_000);
    await expect(card(page).getByText('The driver isn’t sharing the van’s position right now.')).toBeVisible();
    expect(own(errors)).toEqual([]);
  });

  for (const answer of ['refused', 'unpaid', 'unreachable'] as const)
    test(`Google ${answer}: the rider gets our own drawing, never a blank map`, async ({ page }) => {
      const errors = trackErrors(page);
      await google(page, answer);
      await rider(page);
      await page.goto('/dashboard');
      await expect(card(page).getByRole('button', { name: 'Street map' })).toBeVisible();
      await expect(page.locator('[data-map]')).toHaveAttribute('data-map', 'drawing');
      await expect(drawing(page)).toBeVisible();
      await expect(onGoogle(page)).toHaveCount(0);
      await expect(card(page).getByText(/About \d+ min away/)).toBeVisible();
      expect(own(errors)).toEqual([]);
    });

  test('the office: vans on Google Maps, one picked, and a dropped connection empties nothing', async ({ page }) => {
    const errors = trackErrors(page);
    await google(page);
    const van = await vanAt(page, { driver_id: 'u1', latitude: 33.6752, longitude: 73.0092, speed_kmh: 30, updated_at: ago(10) });
    await page.goto('/admin/dashboard');
    const map = page.getByRole('region', { name: 'Google map of today’s vans' });
    const pin = map.getByRole('button', { name: /^EE-12,/ });
    await expect(pin).toBeVisible();
    await expect(page.getByText('1 of 1 on map')).toBeVisible();
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('link', { name: 'Google Maps' })).toHaveAttribute('href', /google\.com\/maps\/search/);
    await shot(page, 'maps-office');
    await map.locator('..').getByRole('button', { name: 'Show all' }).click();
    await expect(pin).toHaveAttribute('aria-pressed', 'false');

    van.down = true;
    await page.route(/rest\/v1\/(daily_assignments|trip_events)/, (route) => route.abort('internetdisconnected'));
    await page.clock.runFor(130_000);
    await expect(page.getByText('No connection just now. Showing the last known places.')).toBeVisible();
    await expect(pin).toBeVisible();
    await expect(page.getByText('No vans planned for today.')).toHaveCount(0);
    expect(own(errors)).toEqual([]);
  });

  test('with no van on the road the office opens no Google map', async ({ page }) => {
    let asked = 0;
    await page.route(/maps\.googleapis\.com/, (route) => {
      asked += 1;
      return route.abort();
    });
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: /Live fleet map/ })).toBeVisible();
    await expect(page.getByText(/of 1 on map/)).toBeVisible();
    expect(asked).toBe(0);
  });

  test('the driver’s phone stays awake, a parked van keeps reporting, and wild guesses are not sent', async ({ page, context }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await serveDriverDay(page);
    // A phone that reports only when asked: how many behave once the van stands still.
    await page.addInitScript(() => {
      const log = { locks: 0, released: 0 };
      const phone = { accuracy: 12, watch: null as PositionCallback | null };
      Object.assign(window, { __log: log, __phone: phone });
      const reading = () => ({ coords: { latitude: 33.6785, longitude: 73.0155, accuracy: phone.accuracy, speed: 0 }, timestamp: Date.now() }) as unknown as GeolocationPosition;
      Object.defineProperty(navigator, 'geolocation', {
        value: { watchPosition: (got: PositionCallback) => { phone.watch = got; setTimeout(() => got(reading()), 10); return 1; }, clearWatch: () => undefined, getCurrentPosition: (got: PositionCallback) => setTimeout(() => got(reading()), 10) },
      });
      Object.defineProperty(navigator, 'wakeLock', {
        value: { request: async () => { log.locks += 1; const lock = { released: false, release: async () => { lock.released = true; log.released += 1; } }; return lock; } },
      });
    });
    await context.grantPermissions(['geolocation']);
    const sent: { method: string; accuracy?: number }[] = [];
    await page.route(/rest\/v1\/van_locations/, (route) => {
      const method = route.request().method();
      sent.push({ method, accuracy: method === 'POST' ? route.request().postDataJSON().accuracy_m : undefined });
      return route.fulfill({ status: 201, body: '' });
    });
    const log = () => page.evaluate(() => (window as unknown as { __log: { locks: number; released: number } }).__log);
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: 'Go Live' }).click();
    await expect.poll(() => sent.length).toBe(1);
    await expect.poll(async () => (await log()).locks).toBe(1);

    // Two minutes parked: riders still get a fresh position about every half minute.
    // (The clock is fast but the network isn't: each step waits for its request.)
    const tens = async (steps: number) => {
      for (let i = 0; i < steps; i += 1) {
        await page.clock.runFor(10_000);
        await page.waitForTimeout(60);
      }
    };
    await tens(12);
    expect(sent.length).toBeGreaterThanOrEqual(3);

    await page.evaluate(() => ((window as unknown as { __phone: { accuracy: number } }).__phone.accuracy = 4000));
    await tens(9);
    expect(sent.map((item) => item.accuracy).filter((metres) => metres !== 12)).toEqual([]);

    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await expect.poll(() => sent.at(-1)?.method).toBe('DELETE');
    await expect.poll(async () => (await log()).released).toBe(1);
    expect(own(errors)).toEqual([]);
  });
});
