import { E2E_TODAY, expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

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
    await expect(sidebar.getByRole('button', { name: /Students/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
    // Each number once: no repeated count tiles under the list.
    await expect(page.getByRole('region', { name: 'Today\'s plan' })).toBeVisible();
    await expect(page.getByText('Total Students')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('admin Fees, Messages and Announcements tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    const sidebar = page.getByRole('complementary', { name: 'Admin sections' });
    await sidebar.getByRole('button', { name: /Fees/ }).click();
    await expect(page.getByRole('heading', { name: 'Fee collection dashboard' })).toBeVisible();
    await sidebar.getByRole('button', { name: /Messages/ }).click();
    await expect(page.getByRole('heading', { name: 'Help Messages' })).toBeVisible();
    await sidebar.getByRole('button', { name: /Announcements/ }).click();
    await expect(page.getByText('Winter timings')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('admin sections: Today inbox and the Riders, Drivers & vans, Money and Setup tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
    await expect(page.getByRole('button', { name: /1 payment receipt to check/ })).toBeVisible();
    const sidebar = page.getByRole('complementary', { name: 'Admin sections' });
    await sidebar.getByRole('button', { name: /Punctuality/ }).click();
    await expect(page.getByText('I told the driver on the phone')).toBeVisible();
    await sidebar.getByRole('button', { name: /Driver Ratings/ }).click();
    await expect(page.getByRole('heading', { name: 'Driver performance' })).toBeVisible();
    await sidebar.getByRole('button', { name: /Driver Leave/ }).click();
    await expect(page.getByText('Family wedding')).toBeVisible();
    await sidebar.getByRole('button', { name: /Receipts/ }).click();
    await expect(page.getByText('TX-0000-TEST')).toBeVisible();
    await sidebar.getByRole('button', { name: /Expenses/ }).click();
    await expect(page.getByText('Wiper blades')).toBeVisible();
    await sidebar.getByRole('button', { name: /Clean Month/ }).click();
    await expect(page.getByText(/discount amount isn.t set yet/)).toBeVisible();
    await sidebar.getByRole('button', { name: /Profit by Route/ }).click();
    await expect(page.getByRole('heading', { name: 'Profit by route' })).toBeVisible();
    // Rarely used reports are folded under "More".
    await sidebar.getByText('More', { exact: true }).click();
    await sidebar.getByRole('button', { name: /Demand/ }).click();
    await expect(page.getByRole('heading', { name: 'Why students leave' })).toBeVisible();
    await sidebar.getByRole('button', { name: /^Safety/ }).click();
    await expect(page.getByRole('heading', { name: 'SOS and reports' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Driver checks' })).toBeVisible();
    await sidebar.getByRole('button', { name: /Extra Rides/ }).click();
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
    await sidebar.getByRole('button', { name: /Stops on the Map/ }).click();
    await expect(page.getByRole('heading', { name: 'Stops on the map' })).toBeVisible();
    await sidebar.getByRole('button', { name: /Settings/ }).click();
    await expect(page.getByRole('heading', { name: 'Nightly summary on WhatsApp' })).toBeVisible();
    await expect(page.getByText('When students can pick their times')).toBeVisible();
    await expect(page.getByLabel('Tomorrow’s pickup closes today at')).toHaveValue('21:00');
    await expect(page.getByLabel('…which close at')).toHaveValue('13:20');
    expect(errors).toEqual([]);
  });

  test('admin on a phone: bottom bar switches sections without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    const bar = page.getByRole('navigation', { name: 'Admin sections' });
    await bar.getByRole('button', { name: /Money/ }).click();
    await expect(page.getByRole('heading', { name: 'Fee collection dashboard' })).toBeVisible();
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
    await expect(page.getByRole('heading', { name: 'Imran Ali' })).toBeVisible();
    await page.getByRole('group', { name: 'Which trip' }).getByRole('button', { name: 'Morning' }).click();
    const trip = page.getByRole('region', { name: "Today's trip" });
    await expect(trip.getByText('3 students')).toBeVisible();
    await expect(trip.getByText('EE-12')).toBeVisible();
    const start = page.getByRole('button', { name: 'START TRIP' });
    await expect(start).toBeDisabled();
    for (const item of ['Fuel', 'Tyres', 'Lights', 'Brakes', 'Mirrors, horn']) {
      await page.getByRole('button', { name: item, exact: true }).first().click();
    }
    await expect(page.getByRole('region', { name: 'Van check' }).getByText('Van checked')).toBeVisible();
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
    const checklist = page.getByRole('region', { name: 'Morning checklist' });
    await expect(checklist).toBeVisible();
    await expect(checklist.getByText('Problems reported by drivers today')).toBeVisible();
    await expect(checklist.getByText(/Heavy traffic · Imran Ali/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('admin Today shows the van board and search finds a student', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Vans today' })).toBeVisible();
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
    const sidebar = page.getByRole('complementary', { name: 'Admin sections' });
    await sidebar.getByRole('button', { name: /Plan a Day/ }).click();
    await expect(page.getByRole('heading', { name: 'Plan a day' })).toBeVisible();
    await expect(page.getByText(/published automatically at about 9:30 PM/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Preview' })).toBeEnabled();
    await sidebar.getByRole('button', { name: /Staff Roles/ }).click();
    await expect(page.getByRole('heading', { name: 'Staff roles' })).toBeVisible();
    await sidebar.getByRole('button', { name: /Attendance/ }).click();
    await expect(page.getByRole('heading', { name: 'Absence alerts' })).toBeVisible();
    await sidebar.getByRole('button', { name: /Settings/ }).click();
    await expect(page.getByRole('heading', { name: 'Daily operations' })).toBeVisible();
    expect(errors.filter((e) => !/\/api\/admin\//.test(e) && !/status of 50[03]/.test(e))).toEqual([]);
  });

  test('starting a trip shares the van’s position, and a breakdown reaches the safety log', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 33.7, longitude: 72.84 });
    await page.goto('/driver/dashboard');
    await page.getByRole('group', { name: 'Which trip' }).getByRole('button', { name: 'Morning' }).click();
    for (const item of ['Fuel', 'Tyres', 'Lights', 'Brakes', 'Mirrors, horn']) {
      await page.getByRole('button', { name: item, exact: true }).first().click();
    }
    const position = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/van_locations'));
    await page.getByRole('button', { name: 'START TRIP' }).click();
    expect((await position).postDataJSON()).toMatchObject({ leg: 'morning', latitude: 33.7, longitude: 72.84 });
    await expect(page.getByText('Students can see where the van is')).toBeVisible();
    const report = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/incidents'));
    await page.getByRole('button', { name: 'Problem' }).click();
    await page.getByRole('button', { name: 'Van problem' }).click();
    expect((await report).postDataJSON()).toMatchObject({ kind: 'breakdown' });
  });

  test('driver runs the morning trip one student at a time', async ({ page }) => {
    await page.goto('/driver/dashboard');
    await page.getByRole('group', { name: 'Which trip' }).getByRole('button', { name: 'Morning' }).click();
    for (const item of ['Fuel', 'Tyres', 'Lights', 'Brakes', 'Mirrors, horn']) {
      await page.getByRole('button', { name: item, exact: true }).first().click();
    }
    await page.getByRole('button', { name: 'START TRIP' }).click();

    // Ayesha is already marked, so Bilal is first, with a call button.
    const now = page.getByRole('region', { name: 'Current student' });
    await expect(now.getByRole('heading', { name: 'Bilal Ahmed' })).toBeVisible();
    await expect(now.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+923001234561');
    await expect(page.getByRole('progressbar', { name: 'Trip progress' })).toHaveAttribute('aria-valuenow', '1');

    await page.getByRole('button', { name: 'PICKED UP' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Bilal picked up' })).toBeVisible();
    await expect(now.getByRole('heading', { name: 'Hira Malik' })).toBeVisible();

    await page.getByRole('button', { name: 'Problem' }).click();
    const sheet = page.getByRole('dialog', { name: 'What happened?' });
    await expect(sheet.getByRole('button', { name: 'Stuck in traffic' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: 'Not coming today' }).click();
    await expect(page.getByRole('button', { name: 'WE ARRIVED' })).toBeVisible();
  });

  test('driver can open the fuel and day-off forms', async ({ page }) => {
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: 'Fuel', exact: true }).last().click();
    await expect(page.getByRole('dialog', { name: 'Add fuel' }).getByLabel('Amount (PKR)')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Day off' }).click();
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
