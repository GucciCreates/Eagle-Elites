import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import { BOARD_DAY, boardWorld, ROUTE, SECTOR } from './board-world';

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage: true });
};
const own = (errors: string[]) => errors.filter((error) => !/\/api\/admin\//.test(error) && !/status of (404|50[03])/.test(error));

test.describe('the sector board', () => {
  test.beforeEach(async ({ context }) => {
    await signIn(context);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  });

  test('the office sees every shift, approves the vans and copies a list', async ({ page }) => {
    const world = boardWorld();
    const errors = trackErrors(page);
    await world.serve(page);
    await page.goto('/admin/dashboard?tab=board');
    await page.getByRole('button', { name: 'Tomorrow' }).click();

    const first = page.getByRole('article', { name: 'E-9 / E-8 / F-8 1st shift' });
    await expect(first.getByText('48 students · 3 vans')).toBeVisible();
    await expect(first.getByText('Needs a look')).toBeVisible();
    // 22 from Wah Route A don't fit in 17 seats; three from Hassan Abdal ride with Taxila.
    await expect(first.getByText(/EE-29/).first()).toBeVisible();
    const ee13 = first.getByRole('region', { name: 'Van EE-13' });
    await expect(ee13.getByText('Hassan Abdal', { exact: true })).toBeVisible();
    await expect(ee13.getByText('Taxila', { exact: true })).toBeVisible();
    // Nobody takes Hassan Abdal to H-12 unless a van is free.
    await expect(page.getByRole('article', { name: 'H-12 1st shift' })).toBeVisible();
    await shot(page, 'board-arrivals');

    const wahB = first.getByRole('region', { name: 'Van EE-12' });
    await wahB.getByRole('button', { name: 'Students (12)' }).click();
    await wahB.getByRole('button', { name: 'Copy list' }).click();
    await expect(page.getByText('List copied. Paste it in WhatsApp.')).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain('*EE-12 · Saleem Khan*');
    expect(text).toContain('1st shift (8:00 AM): Wah Route B → E-9 / E-8 / F-8');
    expect(text).toContain('*7:00 AM Lala Rukh* (6)');
    expect(text).not.toMatch(/\+92|03\d\d/);

    await first.getByRole('button', { name: 'Approve for every Thursday' }).click();
    await expect(page.getByText('1st shift approved for every Thursday.')).toBeVisible();
    await expect(first.getByText('Approved', { exact: true })).toBeVisible();
    expect(world.state.log[0]).toMatchObject({ action: 'approve', date: BOARD_DAY, every: true });

    // Changing a van by hand.
    await first.getByRole('button', { name: 'Change vans' }).click();
    await first.getByLabel('Van for all of Taxila').selectOption({ label: 'EE-11 · 17 seats' });
    await expect(first.getByLabel('Driver of EE-11')).toBeVisible();
    await shot(page, 'board-editor');
    await first.getByRole('button', { name: 'Save vans' }).click();
    await expect(first.getByRole('region', { name: 'Van EE-11' }).getByText('11 of 17')).toBeVisible();

    await page.getByRole('tab', { name: 'Departures' }).click();
    await expect(page.getByRole('article', { name: 'E-9 / E-8 / F-8 1st departure' })).toBeVisible();
    await shot(page, 'board-departures');
    await page.getByRole('tab', { name: 'By home area' }).click();
    await expect(page.getByRole('region', { name: 'Wah Cantt' }).getByRole('heading', { name: 'Wah Route A' })).toBeVisible();
    await shot(page, 'board-areas');

    await page.getByRole('button', { name: 'Tell students now' }).click();
    await expect(page.getByText(/students can see their van/)).toBeVisible();
    await page.getByRole('tab', { name: 'Arrivals' }).click();
    await page.getByRole('tab', { name: 'By sector' }).click();
    await expect(first.getByText('Students told')).toBeVisible();
    // A list with no van is nothing to tell anyone; the office sees it in red.
    await expect(page.getByRole('button', { name: 'Tell students now' })).toHaveCount(0);
    await expect(page.getByRole('article', { name: 'H-12 1st shift' }).getByText('No van', { exact: true }).first()).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'board-phone');
    expect(own(errors)).toEqual([]);
  });

  test('sectors, home routes and shifts are set up in one place', async ({ page }) => {
    const world = boardWorld();
    const errors = trackErrors(page);
    await world.serve(page);
    await page.goto('/admin/dashboard?tab=sectors');
    await expect(page.getByRole('region', { name: 'E-9 / E-8 / F-8' }).getByText('Skans')).toBeVisible();
    await shot(page, 'setup-sectors');
    await page.getByRole('tab', { name: /^Home routes/ }).click();
    await page.getByRole('button', { name: 'Edit Wah Route A' }).click();
    const form = page.getByRole('form', { name: 'Change Wah Route A' });
    await expect(form.getByLabel('Stop 1 name')).toHaveValue('Gudwal');
    await shot(page, 'setup-route');
    await form.getByRole('button', { name: 'Save home route' }).click();
    await expect(page.getByText('Wah Route A saved')).toBeVisible();
    expect(world.state.log.at(-1)).toMatchObject({ path: 'rpc/save_home_route', p_id: ROUTE.wahA });
    await page.getByRole('tab', { name: /^Shifts/ }).click();
    await page.getByRole('region', { name: 'H-12 Departures' }).getByRole('button').first().click();
    await shot(page, 'setup-shifts');
    const shift = page.getByRole('form', { name: 'New departure' });
    await shift.getByRole('textbox').first().fill('3rd departure');
    await shift.locator('input[type=time]').first().fill('16:30');
    await shift.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('3rd departure saved')).toBeVisible();
    expect(world.state.log.at(-1)).toMatchObject({ path: 'rpc/save_shift', p_shift: { sector_id: SECTOR.h12 } });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(own(errors)).toEqual([]);
  });

  test('before the database update, the board and setup say so', async ({ page }) => {
    const world = boardWorld();
    world.state.ready = false;
    await world.serve(page);
    await page.route('**/api/admin/runs', (route) => route.fulfill({ json: { ok: true, day: { ...world.day('2026-12-09'), board: null } } }));
    await page.goto('/admin/dashboard?tab=board');
    await expect(page.getByText(/The board fills itself once/)).toBeVisible();
    await page.getByRole('button', { name: /Open Setup/ }).click();
    await expect(page.getByText(/database update/)).toBeVisible();
  });
});
