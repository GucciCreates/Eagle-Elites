import { expect, test } from './fixtures';
import { horizontalOverflow, trackErrors } from './helpers';

// The owner's test version of the new student app. It must work with no login and reach nothing outside the page.
test('the test student app opens without a login and sends nothing', async ({ page, request }) => {
  expect((await request.get('/student-app')).headers()['x-robots-tag']).toContain('noindex');
  const errors = trackErrors(page);
  const sent: string[] = [];
  page.on('request', (sending) => {
    const url = new URL(sending.url());
    if (sending.method() !== 'GET' || url.port === '54321') sent.push(url.href);
  });
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/student-app');
  const next = page.getByRole('region', { name: 'Next ride' });
  await expect(next).toContainText('8:30 AM');
  await page.getByRole('link', { name: 'Departure', exact: true }).click();
  await page.getByRole('region', { name: 'My departures' }).getByRole('button', { name: /Fri/ }).click();
  const times = page.getByRole('group', { name: 'Departure' }).getByRole('button', { name: /PM/ });
  await times.nth(1).click();
  await expect(times.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/^Going home at/)).toBeVisible();
  await page.getByRole('link', { name: 'Fees', exact: true }).click();
  await page.getByRole('button', { name: 'Upload receipt' }).click();
  await expect(page.getByRole('dialog')).toContainText('Example account');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Gave cash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hammad' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send to the office' }).click();
  await expect(page.getByText('Waiting for the office').first()).toBeVisible();
  await page.getByRole('button', { name: 'New student' }).click();
  await expect(page.getByRole('heading', { name: 'Your weekly times' })).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});
