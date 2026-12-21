import type { Page } from '@playwright/test';
import { LISTS, type ListKey, type Lists } from '@/lib/import/lists';
import { planImport, type World } from '@/lib/import/plan';
import { E2E_TODAY, expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

/** Made-up go-live lists: 20 vans, 20 drivers, 300 riders on ten routes. */
const ROUTES = Array.from({ length: 10 }, (_, i) => `Test Route ${String.fromCharCode(65 + i)}`);
const SECTORS = ['Sector T1', 'Sector T2'];
const rows: Record<ListKey, string[][]> = {
  universities: [['Test Uni One', 'Sector T1', '10,000'], ['Test Uni Two', 'Sector T2', '12,000']],
  routes: ROUTES.flatMap((route) => Array.from({ length: 3 }, (_, i) => [i ? '' : route, '', `${route.slice(5)} stop ${i + 1}`, String(i * 6), SECTORS[i] ?? '', ['50', '60'][i] ?? ''])),
  shifts: SECTORS.flatMap((sector) => [[sector, 'Arrival', '1st shift', '8:00 AM', '8:00 AM', ''], [sector, 'Departure', '1st departure', '2:00 PM', '12:30 PM', '']]),
  vans: Array.from({ length: 20 }, (_, i) => [`TV-${i + 1}`, i % 2 ? 'Hiace' : 'Coaster', i % 2 ? '17' : '28', ROUTES[Math.floor(i / 2)], '']),
  drivers: Array.from({ length: 20 }, (_, i) => [`Test Driver ${i + 1}`, `0301 ${String(i + 1).padStart(7, '0')}`, `driver${i + 1}@example.test`, '', `TV-${i + 1}`, '']),
  riders: Array.from({ length: 300 }, (_, i) => [`Test Rider ${i + 1}`, `0302 ${String(i + 1).padStart(7, '0')}`, `rider${i + 1}@example.test`, i % 2 ? 'M' : 'F', i % 20 < 10 ? 'Test Uni One' : 'Test Uni Two', ROUTES[i % 10], `${ROUTES[i % 10].slice(5)} stop ${(i % 3) + 1}`,
    'Mon-Fri', '1st shift', '1st departure', '15 Jan 2027', '', '', '', `Guardian ${i + 1}`, 'Father', `0303 ${String(i + 1).padStart(7, '0')}`]),
};
const sheet = (list: ListKey, body = rows[list]) => [LISTS.find((item) => item.key === list)!.columns.map((column) => column.name), ...body].map((row) => row.join('\t')).join('\n');

const EMPTY: World = { today: E2E_TODAY, tomorrowClosed: false, areas: [], sectors: [], universities: [], groups: [], homeRoutes: [], stops: [], links: [], shifts: [], gateTimes: [], runs: [], vans: [], drivers: [], riders: [], bookings: [], semesters: [] };

/** Answers for the server with the app's own checker. */
async function serve(page: Page, options: { ready?: boolean; dropSave?: boolean } = {}) {
  const log: string[] = [];
  let last: unknown = null;
  await page.route('**/api/admin/import', async (route) => {
    if (options.ready === false) return route.fulfill({ json: { ok: true, ready: false } });
    if (route.request().method() === 'GET') return route.fulfill({ json: { ok: true, ready: true, last } });
    const body = route.request().postDataJSON() as { action: string; lists?: Lists; fingerprint?: string };
    log.push(body.action);
    if (body.action === 'undo') {
      last = null;
      return route.fulfill({ json: { ok: true, ready: true, left: 0, last } });
    }
    let next = 0;
    const { preview } = planImport(body.lists!, EMPTY, { owner: true, newId: () => `id-${(next += 1)}` });
    if (body.action === 'check') return route.fulfill({ json: { ok: true, ready: true, preview, fingerprint: 'print' } });
    expect(body.fingerprint).toBe('print');
    last = { id: 'import-1', at: `${E2E_TODAY}T05:10:00Z`, summary: { counts: preview.counts, riders_saved: 300, rides: 6600, first: '2026-12-01', last: '2026-12-31' } };
    if (options.dropSave) return route.abort();
    return route.fulfill({ json: { ok: true, ready: true, summary: {}, last } });
  });
  return log;
}
const paste = async (page: Page, list: ListKey, text = sheet(list)) => {
  const { title } = LISTS.find((item) => item.key === list)!;
  const row = page.getByRole('region', { name: 'Your lists' }).getByRole('button', { name: new RegExp(`^${title}`) });
  if ((await row.getAttribute('aria-expanded')) === 'false') await row.click();
  const box = page.getByLabel(`Paste ${title}`);
  await box.fill(text);
};
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage: true });
};
const own = (errors: string[]) => errors.filter((error) => !/status of (404|50[03])|ERR_FAILED/.test(error));

test.describe('importing the office’s lists', () => {
  test.beforeEach(async ({ context }) => {
    await signIn(context);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  });

  test('20 vans and 300 riders: paste, fix, answer, save and undo', async ({ page }) => {
    const errors = trackErrors(page);
    const log = await serve(page);
    await page.goto('/admin/dashboard?tab=import');
    await expect(page.getByRole('heading', { name: 'Your lists' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check the lists' })).toBeDisabled();
    await shot(page, 'import-start');

    for (const list of LISTS) {
      if (list.key === 'vans') await paste(page, 'vans', sheet('vans', rows.vans.map((row, i) => (i === 4 ? [row[0], row[1], '', row[3], ''] : row))));
      else if (list.key === 'riders') await paste(page, 'riders', sheet('riders', rows.riders.map((row, i) => (i < 3 ? row.with(5, ['Tst Route A', 'Test Route B', 'Test Route C'][i]) : i === 10 ? row.with(5, 'Tst Route A') : i === 5 ? row.with(1, '0302 12') : row))));
      else await paste(page, list.key);
    }
    await expect(page.getByText('300 rows, 17 columns recognised')).toBeVisible();
    await page.getByRole('button', { name: 'Check the lists' }).click();

    // One line for the misspelt route, however many riders have it.
    const wrong = page.getByRole('region', { name: '2 things to fix' });
    await expect(wrong.getByText('Did you mean “Test Route A”?')).toBeVisible();
    await expect(wrong.getByText('The same on 1 other row: 12.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save everything' })).toHaveCount(0);
    await shot(page, 'import-problems');
    await wrong.getByLabel('Home route, on 2 rows').fill('Test Route A');
    await wrong.getByLabel('Phone').fill('0302 0000006');
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(wrong).toHaveCount(0);

    // A missing seat count is asked, never filled in, and the rest can go.
    const questions = page.getByRole('region', { name: '1 question for the owner' });
    await expect(questions.getByText('How many students can sit in TV-5?')).toBeVisible();
    await questions.getByRole('button', { name: 'Copy the questions' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('1. How many students can sit in TV-5?');
    await expect(page.getByRole('status').filter({ hasText: 'Ready to save' })).toContainText('19 vans, 19 drivers and 300 riders. 2 rows wait');
    await shot(page, 'import-ready');
    await questions.getByLabel('Seats').fill('28');
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Ready to save' })).toContainText('20 vans, 20 drivers and 300 riders.');
    await page.getByRole('button', { name: 'Save everything' }).click();

    await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
    await expect(page.getByText('6,600 riding days are booked')).toBeVisible();
    await shot(page, 'import-saved');
    await page.getByRole('button', { name: 'Undo this import' }).click();
    await expect(page.getByText('Undone. Everything is as it was before the import.')).toBeVisible();
    expect(log).toEqual(['check', 'check', 'check', 'save', 'undo']);
    expect(own(errors)).toEqual([]);
  });

  test('a save whose answer got lost is still shown as saved, and can be undone later', async ({ page }) => {
    await serve(page, { dropSave: true });
    await page.goto('/admin/dashboard?tab=import');
    await paste(page, 'universities');
    await page.getByRole('button', { name: 'Check the lists' }).click();
    await page.getByRole('button', { name: 'Save everything' }).click();
    await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
    await page.reload();
    await page.goto('/admin/dashboard?tab=import');
    const last = page.getByRole('region', { name: 'Last import' });
    await last.getByRole('button', { name: 'Undo' }).click();
    await last.getByRole('button', { name: 'Yes, undo it' }).click();
    await expect(last).toHaveCount(0);
  });

  test('uploads a CSV, explains an Excel file, and gives a blank file for each list', async ({ page }) => {
    await serve(page);
    await page.goto('/admin/dashboard?tab=import');
    const upload = page.locator('input[type=file]');
    await upload.setInputFiles({ name: 'unis.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') });
    await expect(page.getByText('This is an Excel file.')).toBeVisible();
    const [blank] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the blank file' }).click()]);
    expect(blank.suggestedFilename()).toBe('eagles-elite-universities.csv');
    await upload.setInputFiles({ name: 'unis.csv', mimeType: 'text/csv', buffer: Buffer.from('University,Sector,Fee\r\nTest Uni One,Sector T1,"10,000"\r\n') });
    await expect(page.getByText('unis.csv: 1 row, 3 columns recognised')).toBeVisible();
  });

  test('fits a phone, and says so before the database update', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await serve(page);
    await page.goto('/admin/dashboard?tab=import');
    await paste(page, 'vans');
    await page.getByRole('button', { name: 'Check the lists' }).click();
    // Said once, not once for each van.
    await expect(page.getByRole('region', { name: '1 thing to fix' })).toContainText('Paste the Home routes list too');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, 'import-phone');
    await page.unroute('**/api/admin/import');
    await serve(page, { ready: false });
    await page.goto('/admin/dashboard?tab=import');
    await expect(page.getByText('appears once the latest database update is applied')).toBeVisible();
  });
});
