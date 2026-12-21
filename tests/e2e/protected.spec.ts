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
    await expect(page.getByRole('region', { name: 'Today\'s summary' })).toBeVisible();
    await expect(page.getByText('Total Students')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the office sees whether student emails are on, and can send itself a test', async ({ page }) => {
    const calls: string[] = [];
    await page.route('**/api/admin/reminders/email', (route) => {
      calls.push(route.request().method());
      return route.fulfill({
        json: route.request().method() === 'POST' ? { ok: true, to: 'office@example.test' } : { ok: true, on: true, from: 'office@example.test', limit: 350, sent: 12, needsUpdate: false },
      });
    });
    await page.goto('/admin/dashboard');
    await openAdmin(page, 'Setup', /^Announcements/);
    await page.getByRole('button', { name: /^Reminders/ }).or(page.getByRole('tab', { name: /^Reminders/ })).first().click();
    const card = page.getByRole('region', { name: 'Student emails' });
    await expect(card).toContainText('12 of 350 sent in the last 24 hours');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/email-card.png`, fullPage: true });
    await card.getByRole('button', { name: 'Send me a test' }).click();
    await expect(page.getByText('Test sent to office@example.test. Check spam too.')).toBeVisible();
    expect(calls).toContain('POST');
  });

  test('admin Fees, Messages and Announcements tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await openAdmin(page, 'Money', /^Fees/);
    await expect(page.getByRole('heading', { name: 'Student fees' })).toBeVisible();
    await openAdmin(page, 'Riders', /^Messages/);
    await expect(page.getByRole('heading', { name: 'Help Messages' })).toBeVisible();
    await openAdmin(page, 'Setup', /^Announcements/);
    await expect(page.getByText('Winter timings')).toBeVisible();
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
    await page.goto('/admin/dashboard');
    await openAdmin(page, 'Riders', /^Applications/);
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

  test('office Fees lists who is past the days to pay, and can pause or give time', async ({ page }) => {
    await page.goto('/admin/dashboard');
    await openAdmin(page, 'Money', /^Fees/);
    await expect(page.getByText('Bilal Ahmed').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Pause rides/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /more time/i }).first()).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/office-fees.png`, animations: 'disabled', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/office-fees-phone.png`, animations: 'disabled', fullPage: true });
  });

  test('admin sections: Today inbox and the Riders, Drivers & vans, Money and Setup tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
    await expect(page.getByRole('button', { name: /1 payment receipt to check/ })).toBeVisible();
    await openAdmin(page, 'Riders', 'Scores');
    await expect(page.getByText('I told the driver on the phone')).toBeVisible();
    // Leave requests and ratings share the Drivers page.
    await openAdmin(page, 'Drivers & vans', /^Drivers( \d+)?$/);
    await expect(page.getByRole('heading', { name: 'Driver performance' })).toBeVisible();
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
    // Pages inside Reports and Routes & shifts: their old links still open them.
    await page.goto('/admin/dashboard?tab=demand');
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
    await page.goto('/admin/dashboard?tab=stops');
    await expect(page.getByRole('heading', { name: 'Stops', exact: true })).toBeVisible();
    await openAdmin(page, 'Setup', 'Rules');
    await expect(page.getByRole('heading', { name: 'Nightly summary', exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Cutoffs through the day' }).getByText('Plan goes out')).toBeVisible();
    // Without the server key (as in CI) the page can't ask, and says so instead.
    await expect(page.getByText(/^(Not connected|Can’t check)$/)).toBeVisible();
    await expect(page.getByLabel('Tomorrow’s pickup time')).toHaveValue('21:00');
    await expect(page.getByLabel('Later returns today')).toHaveValue('13:20');
    // The WhatsApp check answers 503 when the server key is missing (as in CI).
    expect(errors.filter((e) => !/status of 503/.test(e))).toEqual([]);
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
    await page.getByRole('navigation', { name: 'riders sections' }).getByRole('button', { name: /Scores/ }).click();
    await expect(page.getByText('I told the driver on the phone')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('signed-in staff see their dashboard link on the landing page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Open admin dashboard' }).first()).toBeVisible();
  });


  test('rider sees a low score and can appeal', async ({ page }) => {
    const day = E2E_TODAY;
    const rider = { id: 'u1', full_name: 'Sana Iqbal', email: 'sana@example.test', phone: '03001234567', institution: 'NUST', role: 'student', status: 'active', fee_status: 'paid', gender: 'female', fee_start_date: '2026-11-15', fee_due_date: '2026-12-15', route_id: 'r2', departure_group_id: null, whatsapp_opt_in: true };
    await page.route(/\/rest\/v1\/profiles/, (route) =>
      route.fulfill({ json: (route.request().headers().accept ?? '').includes('pgrst.object') ? rider : [rider] }),
    );
    const strike = (id: string, kind: string, points: number) => ({ id, student_id: 'u1', strike_date: day, kind, points, note: null, status: 'active', appeal_reason: null, decision_note: null });
    await page.route(/\/rest\/v1\/student_strikes/, (route) => route.fulfill({ json: [strike('k8', 'no_show', 1), strike('k9', 'kept_waiting', 0.5), strike('k10', 'other', 1), strike('k11', 'late_cancel', 0.5), strike('k12', 'missed_return', 1)] }));
    await page.route(/\/rpc\/appeal_strike/, (route) => route.fulfill({ json: { status: 'appealed' } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');
    // The top bar's score button opens Me at the record card.
    await page.getByRole('button', { name: 'My score: 60 out of 100' }).click();
    const record = page.getByRole('region', { name: 'My record' });
    await expect(record.getByText('Your score is getting low')).toBeInViewport();
    await expect(record.getByText('−10')).toHaveCount(0);
    await record.getByRole('button', { name: 'See what happened and appeal' }).click();
    await expect(record.getByText('−10')).toHaveCount(3);
    await expect(record.getByText('−5')).toHaveCount(2);
    await record.getByRole('button', { name: 'Appeal' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Appeal this' });
    await sheet.getByLabel('What happened?').fill('I was at the stop');
    await sheet.getByRole('button', { name: 'Send appeal' }).click();
    await expect(page.getByText('Appeal sent. The office will decide soon.')).toBeVisible();
    await expect(record.getByRole('button', { name: 'Appeal' })).toHaveCount(4);
    if (process.env.SHOT) await record.screenshot({ path: `${process.env.SHOT}/new-score.png` });
  });

  test('admin morning checklist shows driver problems', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    const checklist = page.getByRole('region', { name: 'Morning readiness' });
    await expect(checklist).toBeVisible();
    await expect(checklist.getByText('Problems reported by drivers today')).toBeVisible();
    await expect(checklist.getByText(/Heavy traffic · Imran Ali/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('admin Today shows the van board and search finds a student', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Live vans' })).toBeVisible();
    await page.getByRole('button', { name: 'Search students, drivers and vans' }).click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await dialog.getByRole('textbox', { name: 'Search' }).fill('bilal');
    await dialog.getByRole('button', { name: /Bilal Ahmed/ }).click();
    await expect(dialog.getByText('Due', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Open in Students' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(errors.filter((e) => !/\/api\/admin\//.test(e) && !/status of 50[03]/.test(e))).toEqual([]);
  });

  test('admin Plan a Day, Staff Roles and Attendance tabs open', async ({ page }) => {
    const errors = trackErrors(page);
    // The server runs on the real date, the browser on the pinned one: answer as it does without runs.
    await page.route('**/api/admin/runs', (route) => route.fulfill({ json: { ok: true, day: null } }));
    await page.goto('/admin/dashboard');
    // The planner is under Setup › Older tools now; its old link still opens it.
    await page.goto('/admin/dashboard?tab=plan');
    await expect(page.getByRole('heading', { name: 'Plan a day' })).toBeVisible();
    await expect(page.getByText(/published automatically at about 9:30 PM/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Preview' })).toBeEnabled();
    await openAdmin(page, 'Setup', 'Staff');
    await expect(page.getByRole('heading', { name: 'Staff roles' })).toBeVisible();
    await openAdmin(page, 'Today', 'Attendance');
    const missed = page.getByRole('region', { name: 'Booked but didn’t come' });
    await expect(missed.getByText('Missed the last 4 booked days')).toBeVisible();
    // Stopping someone's rides takes a second tap.
    await missed.getByRole('button', { name: 'Stop their rides' }).click();
    await expect(missed.getByRole('button', { name: 'Yes, remove 12 days' })).toBeVisible();
    await missed.getByRole('button', { name: 'Keep them' }).click();
    await openAdmin(page, 'Setup', 'Rules');
    await expect(page.getByRole('heading', { name: /Daily cutoffs/ })).toBeVisible();
    expect(errors.filter((e) => !/\/api\/admin\//.test(e) && !/status of 50[03]/.test(e))).toEqual([]);
  });

  test('the office sees who hasn’t booked, full vans and semester dates', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/dashboard?tab=schedule');
    await expect(page.getByRole('region', { name: 'Not booked yet' }).getByText('Hira Malik')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Vans too full' }).getByText('Monday 7:10 AM: 34 booked, 28 seats')).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/office-next-week.png`, animations: 'disabled' });
    await openAdmin(page, 'Setup', 'Calendar');
    const terms = page.getByRole('region', { name: 'Semester dates' });
    await expect(terms.getByText('1 Sept 2026 to 22 Jan 2027')).toBeVisible();
    await expect(terms.getByText(/Semester booking is off until you add dates for/)).toContainText('Air University');
    await expect(page.getByRole('region', { name: 'University breaks' }).getByText(/Winter break/)).toBeVisible();
    let sent: unknown = null;
    await page.route(/\/rest\/v1\/semesters/, (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { id: 'm2', ...(sent as object) } });
    });
    await terms.getByRole('button', { name: 'Add semester' }).click();
    await terms.getByLabel('University').selectOption('Air University');
    await terms.getByLabel('First day').fill('2026-09-07');
    await terms.getByLabel('Last day').fill('2027-01-15');
    await terms.getByRole('button', { name: 'Save dates' }).click();
    await expect(terms.getByText('7 Sept 2026 to 15 Jan 2027')).toBeVisible();
    expect(sent).toEqual({ university: 'Air University', starts_on: '2026-09-07', ends_on: '2027-01-15' });
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/office-semesters.png`, animations: 'disabled', fullPage: true });
    expect(errors.filter((e) => !/\/api\/admin\//.test(e) && !/status of 50[03]/.test(e))).toEqual([]);
  });

  test('a student who books but doesn’t come is marked in the list and on their card', async ({ page }) => {
    await page.goto('/admin/dashboard?tab=students');
    const row = page.getByRole('row').filter({ hasText: 'Bilal Ahmed' });
    await expect(row.getByText('Books but doesn’t come')).toBeVisible();
    await row.getByText('Bilal Ahmed').click();
    await expect(page.getByText(/Missed the last 4 booked days/)).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/office-rider-card.png`, animations: 'disabled' });
  });

  test('Profit by Route opens Accounting, and Accounting opens the unpaid list', async ({ page }) => {
    await page.goto('/admin/dashboard?tab=profit');
    // The Money menu links to Accounting too.
    await expect(page.getByRole('link', { name: 'Accounting', exact: true }).first()).toHaveAttribute('href', '/admin/accounting');
    await page.getByRole('link', { name: /^Accounting\s+\S/ }).click();
    await expect(page).toHaveURL(/\/admin\/accounting$/);
    await page.getByRole('button', { name: 'See who' }).click();
    await expect(page.getByRole('heading', { name: 'Student fees', exact: true, level: 2 })).toBeVisible();
  });

  test('accounting page loads', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/admin/accounting');
    await expect(page.getByText('Expected Revenue')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
