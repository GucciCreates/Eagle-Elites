import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

test.describe('route protection (signed out)', () => {
  for (const [path, login] of [
    ['/dashboard', '/auth/login'],
    ['/onboarding/profile', '/auth/login'],
    ['/onboarding/photos', '/auth/login'],
    ['/admin/dashboard', '/admin/login'],
    ['/driver/dashboard', '/driver/login'],
  ]) {
    test(`${path} redirects to ${login}`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      expect(new URL(response.headers().location, 'http://127.0.0.1:3000').pathname).toBe(login);
    });
  }

  test('a forged session cookie is rejected', async ({ request }) => {
    const forged = 'base64-' + Buffer.from(JSON.stringify({ access_token: 'not-a-jwt', user: { id: 'u1' } })).toString('base64url');
    const response = await request.get('/admin/dashboard', {
      maxRedirects: 0,
      headers: { cookie: `sb-127-auth-token=${forged}` },
    });
    expect(response.status()).toBe(307);
  });
});

test.describe('signed-in staff', () => {
  test.beforeEach(async ({ context }) => signIn(context));

  test('the office sees new students and who stopped signing up, on a phone too', async ({ page }) => {
    const errors = trackErrors(page);
    const stopped = [
      { id: 'n1', full_name: 'Sana Iqbal', email: 'sana@example.test', phone: '03001234567', status: 'payment_pending', created_at: '2026-12-06T07:00:00' },
      { id: 'n2', full_name: 'Omar Raza', email: 'omar@example.test', phone: null, status: 'incomplete', created_at: '2026-12-01T07:00:00' },
    ];
    await page.route('**/rest/v1/profiles*status=in.*', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: stopped, headers: { 'Access-Control-Allow-Origin': '*' } }) : route.fallback()));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/dashboard#students');
    await expect(page.getByRole('heading', { name: 'New students', level: 1 })).toBeVisible();
    await expect(page.getByRole('article', { name: 'Usman Tariq' })).toBeVisible();
    const list = page.getByRole('region', { name: 'Didn’t finish signing up' });
    await expect(list.getByRole('listitem').first()).toContainText(/Sana Iqbal.*Missing CNIC photos · started \d+ days? ago/);
    await expect(list.getByRole('link', { name: 'WhatsApp Sana Iqbal' })).toHaveAttribute('href', /^https:\/\/wa\.me\/923001234567\?text=Hi%20Sana/);
    await expect(list.getByRole('listitem').nth(1)).toContainText('Missing their details');
    await expect(list.getByRole('link', { name: 'Email Omar Raza' })).toHaveAttribute('href', 'mailto:omar@example.test');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/office-phone.png`, animations: 'disabled', fullPage: true });

    // Tabs support arrow keys and filter the view cleanly.
    const allTab = page.getByRole('tab', { name: /All/ });
    const pendingTab = page.getByRole('tab', { name: /Pending/ });
    const unfinishedTab = page.getByRole('tab', { name: /Unfinished/ });
    await allTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(pendingTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('region', { name: 'Didn’t finish signing up' })).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(unfinishedTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('article', { name: 'Usman Tariq' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Didn’t finish signing up' })).toBeVisible();

    // Search filters the active list and clears back.
    await page.getByLabel('Search students').fill('Omar');
    await expect(page.getByRole('region', { name: 'Didn’t finish signing up' }).getByRole('listitem')).toHaveCount(1);
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page.getByRole('region', { name: 'Didn’t finish signing up' }).getByRole('listitem')).toHaveCount(2);

    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);
    // The fake server has no picture files for the sample student's five photos.
    expect(errors.filter((error) => !/404/.test(error))).toEqual([]);
  });

  test('a driver sees the holding page, and can log out', async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 378, height: 720 });
    await page.goto('/driver/dashboard');
    await expect(page.getByText('Your trips will show here soon. For now, ask the office.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Call the office' })).toHaveAttribute('href', /^tel:\+92/);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/driver-phone.png`, animations: 'disabled' });
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/driver\/login$/);
    expect(errors).toEqual([]);
  });

  test('office checks each CNIC photo, then approves with a first riding day', async ({ page }) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    const reviews: Record<string, unknown>[] = [];
    const changes: Record<string, unknown>[] = [];
    await page.route('**/rest/v1/rpc/review_document', (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
      reviews.push(route.request().postDataJSON());
      return route.fulfill({ json: 'pending', headers: cors });
    });
    await page.route('**/rest/v1/profiles*', (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      changes.push(route.request().postDataJSON());
      return route.fulfill({ json: [{ id: 's4' }], headers: cors });
    });
    await page.goto('/admin/dashboard#students');
    await expect(page.getByText('Usman Tariq').first()).toBeVisible();
    await expect(page.getByText(/Khalid Khan/).first()).toBeVisible();
    const card = page.getByRole('article', { name: 'Usman Tariq' });
    const good = card.getByRole('button', { name: /looks good/ });
    // The passport photo and the four CNIC sides.
    await expect(good).toHaveCount(5);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/office-photos.png`, animations: 'disabled', fullPage: true });
    for (let i = 0; i < 5; i += 1) await good.nth(i).click();
    await expect(card.getByLabel(/First day they can ride/)).toHaveValue('2026-12-10');
    await card.getByLabel('Route').selectOption('r2');
    await card.getByRole('button', { name: /^Approve/ }).click();
    await expect.poll(() => changes.length).toBe(1);
    expect(changes[0]).toMatchObject({ status: 'active', route_id: 'r2', fee_start_date: '2026-12-10' });
    await expect(card).toHaveCount(0);
  });

  test('signed-in staff see their dashboard link on the landing page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Open admin dashboard' }).first()).toBeVisible();
  });

});
