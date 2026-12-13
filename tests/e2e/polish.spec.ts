import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import { serveDriverDay } from './driver-day';

/** The map has a drawing (computers) and cards (phones); both hold the same stops. */
const map = (page: Page) => page.locator('#corridors [data-corridors]:visible');

test.describe('corridor map', () => {
  test('a stop shows real times for the chosen campus, and is carried to sign-up', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    const card = map(page).getByRole('group', { name: 'B-17 Multi Gardens' });
    await map(page).getByRole('button', { name: /^NUST/ }).click();
    await map(page).getByRole('button', { name: 'B-17 Multi Gardens' }).click();
    await expect(card).toContainText('to NUST');
    await expect(card).toContainText(/6:30\sAM · 7:10\sAM · 8:40\sAM/);
    await expect(card).toContainText('Only 3 seats left');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);

    await map(page).getByRole('button', { name: 'B-17 Multi Gardens' }).click();
    await card.getByRole('link', { name: 'Select this stop' }).click();
    await expect(page).toHaveURL(/\/auth\/signup$/);
    const picked = await page.evaluate(() => Object.values({ ...localStorage, ...sessionStorage }).find((value) => value.includes('routeId')));
    expect(JSON.parse(picked!)).toMatchObject({ routeId: 'r2', stop: 'B-17 MultiGardens' });
    expect(errors).toEqual([]);
  });

  test('a stop we don’t list is never promised; a corridor can be picked out', async ({ page }) => {
    await page.goto('/');
    await map(page).getByRole('button', { name: 'Chaklala' }).click();
    const card = map(page).getByRole('group', { name: 'Chaklala' });
    await expect(card.getByRole('link', { name: 'Ask about this stop' })).toHaveAttribute('href', /wa\.me/);
    await expect(card.getByRole('link', { name: /Select/ })).toHaveCount(0);
    const filters = page.getByRole('group', { name: 'Show a corridor' });
    await filters.getByRole('button', { name: 'Islamabad sectors' }).click();
    await expect(filters.getByRole('button', { name: 'Islamabad sectors' })).toHaveAttribute('aria-pressed', 'true');
    await expect(card).toHaveCount(0);
    await expect(map(page).getByRole('button', { name: 'Chaklala' })).toHaveClass(/opacity-40/);
  });

  test('phones get one card per corridor, and nothing runs off the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await map(page).getByLabel('Going to').selectOption({ label: 'NUST' });
    await map(page).getByRole('button', { name: 'B-17 Multi Gardens' }).click();
    await expect(map(page).getByRole('group', { name: 'B-17 Multi Gardens' })).toContainText('Only 3 seats left');
    await page.getByRole('group', { name: 'Show a corridor' }).getByRole('button', { name: /Rawalpindi/ }).click();
    await expect(map(page).getByRole('button', { name: 'Saddar Rwp' })).toBeInViewport();
    await expect(map(page).getByRole('button', { name: 'Taxila' })).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test('the fleet section shows three vehicles, with the AC price the fares use', async ({ page }) => {
  await page.goto('/');
  const fleet = page.locator('#fleet');
  await expect(fleet.getByRole('heading', { level: 3 })).toHaveText(['Executive AC Coaster', 'Toyota Hiace Grand Cabin', 'Standard Coaster Shuttle']);
  await expect(fleet).toContainText('+ PKR 500 / mo AC upgrade');
});

test('the golden bar runs while a page opens, then leaves', async ({ page }) => {
  await page.goto('/');
  const bar = page.locator('.ee-route-bar');
  await expect(bar).toHaveAttribute('data-state', 'done');
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    new MutationObserver(() => seen.push(document.querySelector('.ee-route-bar')!.getAttribute('data-state')!)).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
  });
  await page.getByRole('link', { name: /^NUST/ }).first().click();
  await expect(page).toHaveURL(/\/campus\/nust$/);
  await expect(bar).toHaveAttribute('data-state', 'done');
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toContain('loading');
});

test('the emailed code confirms a new account', async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  const user = { id: 'u9', aud: 'authenticated', role: 'authenticated', email: 'new@example.test', user_metadata: {}, app_metadata: {}, identities: [{ id: 'x' }], created_at: '2026-12-09T05:00:00Z' };
  await page.route('**/auth/v1/signup*', (route) => route.fulfill({ json: user }));
  await page.route('**/auth/v1/verify*', (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    return body.token === '482910'
      ? route.fulfill({ json: { access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, refresh_token: 'r', user } })
      : route.fulfill({ status: 403, json: { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' } });
  });
  await page.goto('/auth/signup');
  await page.getByLabel(/full name/i).fill('Sana Malik');
  await page.getByLabel(/email/i).first().fill('new@example.test');
  await page.locator('input[type=password]').first().fill('Practice-Pass-1');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  const code = page.getByLabel(/code/);
  await code.fill('12');
  await page.getByRole('button', { name: 'Confirm my email' }).click();
  await expect(page.getByText('Type all the numbers of the code.')).toBeVisible();
  await code.fill('111111');
  await page.getByRole('button', { name: 'Confirm my email' }).click();
  await expect(page.getByText(/That code didn’t work/)).toBeVisible();
  await code.fill('482 910');
  await page.getByRole('button', { name: 'Confirm my email' }).click();
  await expect.poll(() => sent.at(-1)).toMatchObject({ email: 'new@example.test', token: '482910', type: 'email' });
  await expect(page.getByText(/That code didn’t work/)).toHaveCount(0);
});

test('the driver is told taps are safe without signal, and when they have arrived', async ({ page, context }) => {
  await signIn(context);
  const state = await serveDriverDay(page);
  await page.goto('/driver/dashboard');
  await expect(page.locator('.drv')).toBeVisible();
  await expect(page.getByText(/Weak or no internet/)).toHaveCount(0);
  state.offline = true;
  await context.setOffline(true);
  await expect(page.getByText(/your taps are saved on this phone/)).toBeVisible();
  state.offline = false;
  await context.setOffline(false);
  await expect(page.getByText(/All your taps have reached the office/)).toBeVisible();
  await page.clock.runFor(6000);
  await expect(page.getByText(/Back online/)).toHaveCount(0);
});

test('the emails keep the parts Supabase fills in, and nothing mail apps strip', () => {
  const read = (name: string) => fs.readFileSync(`docs/emails/${name}.html`, 'utf8');
  expect(read('confirm-signup')).toContain('{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email');
  expect(read('confirm-signup')).toContain('{{ .Token }}');
  expect(read('reset-password')).toContain('{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery');
  for (const name of ['confirm-signup', 'reset-password']) expect(read(name)).not.toMatch(/<style|<script|class=|display:\s*flex|ConfirmationURL/);
});
