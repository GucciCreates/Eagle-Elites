import { expect, test } from './fixtures';
import { horizontalOverflow, trackErrors } from './helpers';

test('the office mock-up opens for the owner, hidden from Google, and sends nothing', async ({ page, request }) => {
  expect((await request.get('/office-app')).headers()['x-robots-tag']).toContain('noindex');
  const errors = trackErrors(page);
  const outside: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' || !r.url().includes('/office-app') && !r.url().includes('/brand/')) outside.push(r.url()); });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/office-app');
  await page.getByRole('button', { name: /^Departures today/ }).click();
  await page.getByRole('button', { name: /^2:35 PM/ }).click();
  await expect(page.getByRole('heading', { name: '2:35 PM departure' })).toBeVisible();
  for (const area of await page.locator('select[data-group]').all()) await area.selectOption('982');
  await page.getByRole('button', { name: /^Send / }).click();
  await page.getByRole('button', { name: 'What students see' }).click();
  await expect(page.getByRole('dialog').locator('.plate')).toHaveText('982');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});
