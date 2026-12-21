import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage: true });
};

type Point = { id: string; name: string; route_id: string; latitude: number | null; longitude: number | null; active: boolean };
type Area = { id: string; name: string; sort_order: number; active: boolean };

/** Stops and areas the office can change, kept in the page so saves stick. */
function stopWorld() {
  let next = 0;
  const points: Point[] = [
    { id: 'p1', name: 'Saddar', route_id: 'r2', latitude: 33.5973, longitude: 73.0479, active: true },
    { id: 'p2', name: 'B-17 MultiGardens', route_id: 'r2', latitude: null, longitude: null, active: true },
    { id: 'p3', name: 'Wah Model Town', route_id: 'r1', latitude: null, longitude: null, active: true },
  ];
  const areas: Area[] = [
    { id: 'z1', name: 'Hassan Abdal', sort_order: 10, active: true },
    { id: 'z2', name: 'Wah Cantt (Br 1–3)', sort_order: 20, active: true },
  ];
  const serve = (page: Page) =>
    page.route(/\/rest\/v1\/(pickup_points|pickup_zones|run_stops|weekly_schedules|profiles\?select=id%2Cpickup_point_id)/, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace('/rest/v1/', '');
      const method = request.method();
      const single = (request.headers().accept ?? '').includes('pgrst.object');
      const id = url.searchParams.get('id')?.replace(/^eq\./, '');
      const reply = (rows: unknown[], status = 200) => route.fulfill({ status, json: single ? rows[0] ?? null : rows });
      if (path === 'profiles') return reply([{ id: 's1', pickup_point_id: 'p1' }]);
      if (path === 'weekly_schedules') return reply([{ student_id: 's2', pickup_point_id: 'p1' }]);
      if (path === 'run_stops') return reply([{ run_id: 'm1', pickup_point_id: 'p2' }]);
      const table: { id: string }[] = path === 'pickup_points' ? points : areas;
      if (method === 'GET') return reply(table);
      if (method === 'POST') {
        const row = { id: `n${++next}`, active: true, latitude: null, longitude: null, ...request.postDataJSON() };
        table.push(row);
        return reply([row], 201);
      }
      const row = table.find((item) => item.id === id);
      if (method === 'PATCH') {
        Object.assign(row!, request.postDataJSON());
        return reply([row]);
      }
      if (method === 'DELETE') {
        table.splice(table.indexOf(row!), 1);
        return reply([{ id }]);
      }
      return route.fallback();
    });
  return { points, areas, serve };
}

test.describe('Setup › Stops', () => {
  test.beforeEach(async ({ context }) => signIn(context));

  test('the office adds, changes, hides and removes stops and areas', async ({ page }) => {
    const world = stopWorld();
    const errors = trackErrors(page);
    await world.serve(page);
    await page.goto('/admin/dashboard?tab=stops');
    await expect(page.getByRole('heading', { name: 'Stops', exact: true })).toBeVisible();
    const pindi = page.getByRole('region', { name: 'Rawalpindi → H-11 / NUST' });
    await expect(pindi.getByText('2 riders')).toBeVisible();
    await expect(pindi.getByText('1 run')).toBeVisible();

    /* ---- add a stop, with its place on the map */
    await page.getByRole('button', { name: 'Add stop' }).click();
    const form = page.getByRole('form', { name: 'New stop' });
    await form.getByRole('button', { name: 'Add stop' }).click();
    await expect(form.getByText('Give the stop a name.')).toBeVisible();
    await form.getByLabel('Stop name').fill(' saddar ');
    await form.getByLabel('Campus it serves').selectOption({ label: 'Rawalpindi → H-11 / NUST' });
    await form.getByRole('button', { name: 'Add stop' }).click();
    await expect(form.getByText('This campus already has “Saddar”.')).toBeVisible();
    await form.getByLabel('Stop name').fill('E-11 Markaz');
    await form.getByLabel(/Location/).fill('somewhere');
    await form.getByRole('button', { name: 'Add stop' }).click();
    await expect(form.getByText(/paste a map link/)).toBeVisible();
    await form.getByLabel(/Location/).fill('33.6996, 72.9751');
    await shot(page, 'stops-add');
    await form.getByRole('button', { name: 'Add stop' }).click();
    await expect(page.getByText('E-11 Markaz added')).toBeVisible();
    await expect(pindi.locator('p', { hasText: 'E-11 Markaz' })).toBeVisible();
    await expect(pindi.getByRole('link', { name: '33.6996, 72.9751' })).toBeVisible();
    expect(world.points.find((point) => point.name === 'E-11 Markaz')).toMatchObject({ route_id: 'r2', latitude: 33.6996, longitude: 72.9751 });

    /* ---- a stop riders use: rename and hide, but no delete */
    await page.getByRole('button', { name: 'Edit Saddar' }).click();
    const saddar = page.getByRole('form', { name: 'Change Saddar' });
    await expect(saddar.getByText(/2 riders\. Riders and runs/)).toBeVisible();
    await expect(saddar.getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await saddar.getByLabel('Stop name').fill('Saddar, Bank Road');
    await saddar.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saddar, Bank Road saved')).toBeVisible();
    await page.getByRole('button', { name: 'Edit Saddar, Bank Road' }).click();
    await page.getByRole('button', { name: 'Hide from new riders' }).click();
    await expect(page.getByText('Saddar, Bank Road is hidden from new riders')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('tab', { name: /Hidden/ }).click();
    await expect(page.locator('p', { hasText: 'Saddar, Bank Road' })).toBeVisible();
    await expect(page.getByText('Hidden', { exact: true })).toBeVisible();
    expect(world.points.find((point) => point.id === 'p1')).toMatchObject({ name: 'Saddar, Bank Road', active: false });
    await page.getByRole('tab', { name: /^All \d/ }).click();

    /* ---- an unused stop can be deleted, after a second tap */
    await page.getByRole('button', { name: 'Edit E-11 Markaz' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: 'Delete for good' }).click();
    await expect(page.getByText('E-11 Markaz deleted')).toBeVisible();
    await expect(pindi.locator('p', { hasText: 'E-11 Markaz' })).toHaveCount(0);
    await shot(page, 'stops-list');

    /* ---- sign-up areas: add, reorder, hide */
    await page.getByRole('tab', { name: 'Sign-up areas' }).click();
    await expect(page.getByRole('heading', { name: 'Sign-up areas' })).toBeVisible();
    await page.getByRole('button', { name: 'Add area' }).click();
    await page.getByLabel('Area name').fill('hassan abdal');
    await page.getByRole('form', { name: 'New area' }).getByRole('button', { name: 'Add area' }).click();
    await expect(page.getByText('That area is already on the list.')).toBeVisible();
    await page.getByLabel('Area name').fill('F-10');
    await page.getByRole('form', { name: 'New area' }).getByRole('button', { name: 'Add area' }).click();
    await expect(page.getByText('F-10 added')).toBeVisible();
    await page.getByRole('button', { name: 'Move F-10 up' }).click();
    await expect(page.getByRole('region', { name: 'Sign-up areas' }).getByRole('listitem').nth(1)).toContainText('F-10');
    await page.getByRole('button', { name: 'Hide Wah Cantt (Br 1–3)' }).click();
    await expect(page.getByText('Wah Cantt (Br 1–3) is hidden')).toBeVisible();
    expect(world.areas.map((area) => [area.name, area.sort_order, area.active])).toEqual([
      ['Hassan Abdal', 10, true],
      ['Wah Cantt (Br 1–3)', 30, false],
      ['F-10', 20, true],
    ]);
    await shot(page, 'stops-areas');
    expect(await horizontalOverflow(page)).toBe(0);
    expect(errors.filter((error) => !/\/api\/admin\//.test(error) && !/status of 50[03]/.test(error))).toEqual([]);
  });
});
