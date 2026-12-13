import { E2E_TODAY, expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

/** Opens an admin page from the sidebar: its section first, then the page under it. */
async function openAdmin(page: Page, section: string, name: string | RegExp) {
  const sidebar = page.getByRole('complementary', { name: 'Admin sections' });
  const group = sidebar.getByRole('button', { name: new RegExp(`^${section}`) });
  if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click();
  await sidebar.getByRole('button', { name }).click();
}

test.describe('route protection (signed out)', () => {
  for (const [path, login] of [
    ['/dashboard', '/auth/login'],
    ['/onboarding/profile', '/auth/login'],
    ['/admin/dashboard', '/admin/login'],
    ['/admin/accounting', '/admin/login'],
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

  test('admin dashboard loads with sidebar sections', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    const sidebar = page.getByRole('complementary', { name: 'Admin sections' });
    await expect(sidebar).toBeVisible();
    for (const section of [/^Today/, /^Riders/, /^Drivers & vans/, /^Money/, /^Setup/]) await expect(sidebar.getByRole('button', { name: section })).toBeVisible();
    await sidebar.getByRole('button', { name: /^Riders/ }).click();
    await expect(page.getByRole('heading', { name: 'Riders directory' })).toBeVisible();
    await sidebar.getByRole('button', { name: /^Today/ }).click();
    await expect(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
    // Each number once: no repeated count tiles under the list.
    await expect(page.getByRole('region', { name: 'Today\'s plan' })).toBeVisible();
    await expect(page.getByText('Total Students')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('admin Fees, Messages and Announcements tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await openAdmin(page, 'Money', /^Fees/);
    await expect(page.getByRole('heading', { name: 'Fee collection dashboard' })).toBeVisible();
    await openAdmin(page, 'Riders', /^Messages/);
    await expect(page.getByRole('heading', { name: 'Help Messages' })).toBeVisible();
    await openAdmin(page, 'Setup', /^Announcements/);
    await expect(page.getByText('Winter timings')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('admin sections: Today inbox and the Riders, Drivers & vans, Money and Setup tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
    await expect(page.getByRole('button', { name: /1 payment receipt to check/ })).toBeVisible();
    await openAdmin(page, 'Riders', 'Punctuality');
    await expect(page.getByText('I told the driver on the phone')).toBeVisible();
    await openAdmin(page, 'Drivers & vans', 'Performance');
    await expect(page.getByRole('heading', { name: 'Driver performance' })).toBeVisible();
    await openAdmin(page, 'Drivers & vans', /^Leave/);
    await expect(page.getByText('Family wedding')).toBeVisible();
    await openAdmin(page, 'Money', /^Receipts/);
    await expect(page.getByRole('region', { name: /Receipt preview/ }).getByText('TX-0000-TEST')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Expense breakdown/ })).toBeVisible();
    await openAdmin(page, 'Money', 'Expenses');
    await expect(page.getByText('Wiper blades')).toBeVisible();
    await openAdmin(page, 'Money', 'Clean month');
    await expect(page.getByText(/discount amount isn.t set yet/)).toBeVisible();
    await openAdmin(page, 'Money', 'Profit');
    await expect(page.getByRole('heading', { name: 'Profit by route' })).toBeVisible();
    await openAdmin(page, 'Setup', 'Demand');
    await expect(page.getByRole('heading', { name: 'Why students leave' })).toBeVisible();
    await openAdmin(page, 'Riders', 'Safety');
    await expect(page.getByRole('heading', { name: 'SOS and reports' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Driver checks' })).toBeVisible();
    await openAdmin(page, 'Today', 'Extra rides');
    await expect(page.getByText('Hira Malik')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fees not paid yet' })).toBeVisible();
    await expect(page.getByText('Fee PKR 500')).toBeVisible();
    await page.getByRole('button', { name: 'Mark paid' }).click();
    await expect(page.getByText('PKR 500 paid')).toBeVisible();
    await page.getByRole('button', { name: 'Add fee' }).click();
    await page.getByLabel('Fee for Hira Malik in rupees').fill('abc');
    await page.getByRole('button', { name: 'Save fee' }).click();
    await expect(page.getByText('Type an amount in rupees')).toBeVisible();
    await page.getByLabel('Fee for Hira Malik in rupees').fill('300');
    await page.getByRole('button', { name: 'Save fee' }).click();
    await expect(page.getByText('Fee PKR 300')).toBeVisible();
    await openAdmin(page, 'Setup', 'Stops');
    await expect(page.getByRole('heading', { name: 'Stops on the map' })).toBeVisible();
    await openAdmin(page, 'Setup', 'Operations');
    await expect(page.getByRole('heading', { name: 'Nightly summary on WhatsApp' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Cutoffs through the day' }).getByText('Plan goes out')).toBeVisible();
    await expect(page.getByText('Not connected')).toBeVisible();
    await expect(page.getByLabel('Tomorrow’s pickup time')).toHaveValue('21:00');
    await expect(page.getByLabel('Later returns today')).toHaveValue('13:20');
    expect(errors).toEqual([]);
  });

  test('admin on a phone: bottom bar switches sections without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    const bar = page.getByRole('navigation', { name: 'Admin sections' });
    await bar.getByRole('button', { name: /Money/ }).click();
    // Choosing a receipt slides its check up over the page; Escape puts it away.
    const preview = page.getByRole('region', { name: /Receipt preview/ });
    await expect(page.getByRole('button', { name: /TX-0000-TEST/ })).toBeVisible();
    await expect(preview).toBeHidden();
    await page.getByRole('button', { name: /TX-0000-TEST/ }).click();
    await preview.getByRole('button', { name: 'Reject' }).click();
    await expect(preview.getByText('Tell the student why')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).toBeHidden();
    await page.getByRole('navigation', { name: 'money sections' }).getByRole('button', { name: /Expenses/ }).click();
    await expect(page.getByText('Wiper blades')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await bar.getByRole('button', { name: /Riders/ }).click();
    await page.getByRole('navigation', { name: 'riders sections' }).getByRole('button', { name: /Punctuality/ }).click();
    await expect(page.getByText('I told the driver on the phone')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('signed-in staff see their dashboard link on the landing page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Open admin dashboard' }).first()).toBeVisible();
  });

  test('driver checks the van before the big Start button unlocks', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/driver/dashboard');
    await expect(page.getByRole('heading', { name: /Imran/ })).toBeVisible();
    await page.getByRole('group', { name: 'Which trip' }).getByRole('button', { name: 'Morning' }).click();
    const trip = page.getByRole('region', { name: "Today's trip" });
    await expect(trip.getByText(/3 riders/)).toBeVisible();
    await expect(page.getByRole('banner').getByText('EE-12')).toBeVisible();
    const start = page.getByRole('button', { name: 'START MORNING TRIP' });
    await expect(start).toBeDisabled();
    for (const item of ['Fuel', 'Tyres', 'Lights', 'Brakes', 'Mirrors & horn']) {
      await page.getByRole('button', { name: item, exact: true }).first().click();
    }
    await expect(page.getByRole('region', { name: 'Van check' }).getByText('All passed')).toBeVisible();
    await expect(start).toBeEnabled();
    expect(errors.filter((e) => !/\/api\/driver\//.test(e))).toEqual([]);
  });

  test('rider sees strikes on Home and can appeal one', async ({ page }) => {
    const day = E2E_TODAY;
    const rider = { id: 'u1', full_name: 'Sana Iqbal', email: 'sana@example.test', phone: '03001234567', institution: 'NUST', role: 'student', status: 'active', fee_status: 'paid', route_id: 'r2', departure_group_id: null, whatsapp_opt_in: true };
    await page.route(/\/rest\/v1\/profiles/, (route) =>
      route.fulfill({ json: (route.request().headers().accept ?? '').includes('pgrst.object') ? rider : [rider] }),
    );
    const strike = (id: string, kind: string, points: number) => ({ id, student_id: 'u1', strike_date: day, kind, points, note: null, status: 'active', appeal_reason: null, decision_note: null });
    await page.route(/\/rest\/v1\/student_strikes/, (route) => route.fulfill({ json: [strike('k8', 'no_show', 1), strike('k9', 'no_show', 2)] }));
    await page.route(/\/rpc\/student_strike_points/, (route) => route.fulfill({ json: 3 }));
    await page.route(/\/rpc\/appeal_strike/, (route) => route.fulfill({ json: { status: 'appealed' } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Me', exact: true }).click();
    // The top bar's strikes button brings the record card into view.
    await page.getByRole('button', { name: 'My record: 3 strikes' }).click();
    const record = page.getByRole('region', { name: 'My record' });
    await expect(record.getByText('3 strikes in the last 30 days')).toBeInViewport();
    await record.getByRole('button', { name: 'See strikes and appeal' }).click();
    await record.getByRole('button', { name: 'Appeal' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Appeal this strike' });
    await sheet.getByLabel('What happened?').fill('I was at the stop');
    await sheet.getByRole('button', { name: 'Send appeal' }).click();
    await expect(page.getByText('Appeal sent. The office will decide soon.')).toBeVisible();
    await expect(record.getByRole('button', { name: 'Appeal' })).toHaveCount(1);
    if (process.env.SHOT) await record.screenshot({ path: `${process.env.SHOT}/new-strikes.png` });
  });

  test('admin morning checklist shows driver problems', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    const checklist = page.getByRole('region', { name: 'Morning readiness checklist' });
    await expect(checklist).toBeVisible();
    await expect(checklist.getByText('Problems reported by drivers today')).toBeVisible();
    await expect(checklist.getByText(/Heavy traffic · Imran Ali/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('admin Today shows the van board and search finds a student', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Live van status board' })).toBeVisible();
    await page.getByRole('button', { name: 'Search students, drivers and vans' }).click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await dialog.getByRole('textbox', { name: 'Search' }).fill('bilal');
    await dialog.getByRole('button', { name: /Bilal Ahmed/ }).click();
    await expect(dialog.getByText('Unpaid')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Open in Students' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(errors.filter((e) => !/\/api\/admin\//.test(e) && !/status of 50[03]/.test(e))).toEqual([]);
  });

  test('admin Plan a Day, Staff Roles and Attendance tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await openAdmin(page, 'Today', 'Plan');
    await expect(page.getByRole('heading', { name: 'Plan a day' })).toBeVisible();
    await expect(page.getByText(/published automatically at about 9:30 PM/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Preview' })).toBeEnabled();
    await openAdmin(page, 'Setup', 'Staff');
    await expect(page.getByRole('heading', { name: 'Staff roles' })).toBeVisible();
    await openAdmin(page, 'Today', 'Attendance');
    await expect(page.getByRole('heading', { name: 'Absence alerts' })).toBeVisible();
    await openAdmin(page, 'Setup', 'Operations');
    await expect(page.getByRole('heading', { name: /Daily cutoffs/ })).toBeVisible();
    expect(errors.filter((e) => !/\/api\/admin\//.test(e) && !/status of 50[03]/.test(e))).toEqual([]);
  });

  test('starting a trip shares the van’s position, and a breakdown reaches the safety log', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 33.7, longitude: 72.84 });
    await page.goto('/driver/dashboard');
    await page.getByRole('group', { name: 'Which trip' }).getByRole('button', { name: 'Morning' }).click();
    for (const item of ['Fuel', 'Tyres', 'Lights', 'Brakes', 'Mirrors & horn']) {
      await page.getByRole('button', { name: item, exact: true }).first().click();
    }
    const position = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/van_locations'));
    await page.getByRole('button', { name: 'START MORNING TRIP' }).click();
    expect((await position).postDataJSON()).toMatchObject({ leg: 'morning', latitude: 33.7, longitude: 72.84 });
    await expect(page.getByText('Sharing location')).toBeVisible();
    const report = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/incidents'));
    await page.getByRole('button', { name: 'Problem' }).click();
    await page.getByRole('button', { name: 'Van problem' }).click();
    expect((await report).postDataJSON()).toMatchObject({ kind: 'breakdown' });
  });

  test('driver runs the morning trip one student at a time', async ({ page }) => {
    await page.goto('/driver/dashboard');
    await page.getByRole('group', { name: 'Which trip' }).getByRole('button', { name: 'Morning' }).click();
    for (const item of ['Fuel', 'Tyres', 'Lights', 'Brakes', 'Mirrors & horn']) {
      await page.getByRole('button', { name: item, exact: true }).first().click();
    }
    await page.getByRole('button', { name: 'START MORNING TRIP' }).click();

    // Ayesha is already marked, so Bilal is first, with a call button.
    const now = page.getByRole('region', { name: 'Current student' });
    await expect(now.getByRole('heading', { name: 'Bilal Ahmed' })).toBeVisible();
    await expect(now.getByRole('link', { name: 'Call Bilal Ahmed' })).toHaveAttribute('href', 'tel:+923001234561');
    await expect(page.getByRole('progressbar', { name: 'Trip progress' })).toHaveAttribute('aria-valuenow', '1');

    await page.getByRole('button', { name: 'PICKED UP' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Bilal picked up' })).toBeVisible();
    await expect(now.getByRole('heading', { name: 'Hira Malik' })).toBeVisible();

    await page.getByRole('button', { name: 'Problem' }).click();
    const sheet = page.getByRole('dialog', { name: 'What happened?' });
    await expect(sheet.getByRole('button', { name: 'Stuck in traffic' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: 'NOT COMING' }).click();
    await expect(page.getByRole('button', { name: 'WE ARRIVED' })).toBeVisible();
  });

  test('driver can open the fuel and day-off forms', async ({ page }) => {
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: 'Log fuel' }).click();
    await expect(page.getByRole('dialog', { name: 'Add fuel' }).getByLabel('Amount (PKR)')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Request leave' }).click();
    await expect(page.getByRole('dialog', { name: 'Ask for a day off' }).getByRole('button', { name: 'Send request' })).toBeVisible();
  });

  test('Profit by Route opens Accounting, and Accounting opens the unpaid list', async ({ page }) => {
    await page.goto('/admin/dashboard?tab=profit');
    await page.getByRole('link', { name: /Accounting/ }).click();
    await expect(page).toHaveURL(/\/admin\/accounting$/);
    await page.getByRole('button', { name: 'See who' }).click();
    await expect(page.getByRole('heading', { name: 'Fee collection dashboard' })).toBeVisible();
  });

  test('accounting page loads', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/accounting');
    await expect(page.getByText('Expected Revenue')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
