import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';
import { cors, QADIR, student, TIMES } from './student-tables';

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/student-${name}.png`, animations: 'disabled', fullPage: !name.startsWith('sheet') });
};
const card = (page: Page) => page.getByRole('region', { name: 'Next ride' });
const sheet = (page: Page) => page.getByRole('dialog');
const day = (page: Page, name: string) => page.getByRole('region', { name: 'My week' }).getByRole('button', { name });

test.beforeEach(async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 360, height: 760 });
});

test('first visit: a time for each day, only from the office’s list', async ({ page }) => {
  const errors = trackErrors(page);
  const { calls } = await student(page, { week: {}, me: { fee_start_date: '2026-12-10', fee_due_date: '2026-12-10' } });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Your weekly times' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Pages' })).toHaveCount(0);
  await expect(page.getByLabel('Mon, arrival')).toHaveValue('a1');
  await expect(page.getByLabel('Mon, departure').locator('option')).toHaveText(['Choose', '2:30 PM', '5:30 PM', 'Not coming']);
  await expect(page.getByRole('button', { name: 'Choose for every day' })).toBeDisabled();
  await shot(page, 'first');

  for (const name of ['Mon', 'Tue', 'Wed', 'Thu']) await page.getByLabel(`${name}, departure`).selectOption({ label: '2:30 PM' });
  await page.getByLabel('Fri, arrival').selectOption({ label: 'Not coming' });
  await expect(page.getByLabel('Fri, departure')).toHaveValue('none');
  // The later arrival doesn't stop at their own stop.
  await page.getByLabel('Tue, arrival').selectOption({ label: '9:50 AM' });
  await expect(page.getByText('The 2nd shift doesn’t stop at Qaiser Karyana.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a stop first' })).toBeDisabled();
  const stops = page.getByLabel('Stop, 2nd shift');
  await expect(stops.locator('option')).toHaveText(['Choose a stop', '8:22 AM · Qadir Town', '8:30 AM · Basti Chowk', '9:20 AM · B17 Gate 2 Opposite, GT Road']);
  await expect(stops.locator('optgroup[label="Other areas"] option')).toHaveCount(1);
  await stops.selectOption('qadir');
  await shot(page, 'first-stop');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Save my times' }).click();

  await expect(page.getByText('Your times are saved')).toBeVisible();
  expect(calls[0].body.p_days).toEqual([
    { day: 1, arrival: 'a1', stop: 'home', departure: 'd1' },
    { day: 2, arrival: 'a2', stop: 'qadir', departure: 'd1' },
    { day: 3, arrival: 'a1', stop: 'home', departure: 'd1' },
    { day: 4, arrival: 'a1', stop: 'home', departure: 'd1' },
    { day: 5, arrival: null, stop: null, departure: null },
  ]);
  await expect(card(page)).toContainText('Tomorrow, Thursday 10 December');
  await expect(card(page)).toContainText('Be at Qaiser Karyana by 6:40 AM');
  await expect(card(page)).toContainText('2:30 PM');
  await expect(day(page, 'Mon')).toContainText('Before your first ride');
  await expect(day(page, 'Fri')).toContainText('Not coming');
  expect(errors).toEqual([]);
});

test('first visit: Copy Monday fills untouched days without overwriting edits', async ({ page }) => {
  await student(page, { week: {}, me: { fee_start_date: '2026-12-10', fee_due_date: '2026-12-10' } });
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: /Copy Monday/ })).toHaveCount(0);

  // Customize Friday before copying Monday.
  await page.getByLabel('Fri, arrival').selectOption({ label: 'Not coming' });
  await page.getByLabel('Mon, departure').selectOption({ label: '2:30 PM' });

  const copyBtn = page.getByRole('button', { name: 'Copy Monday to the other days' });
  await expect(copyBtn).toBeVisible();
  await copyBtn.click();

  await expect(page.getByLabel('Tue, departure')).toHaveValue('d1');
  await expect(page.getByLabel('Wed, departure')).toHaveValue('d1');
  await expect(page.getByLabel('Thu, departure')).toHaveValue('d1');
  // Friday stayed "Not coming".
  await expect(page.getByLabel('Fri, arrival')).toHaveValue('none');
  await expect(page.getByLabel('Fri, departure')).toHaveValue('none');
  // Nothing left to copy, so the shortcut disappears.
  await expect(copyBtn).toHaveCount(0);
});

test('fees: Copy account number and Copy IBAN copy clean values', async ({ page }) => {
  await page.addInitScript(() => {
    const writes: string[] = [];
    (window as unknown as { __copied: string[] }).__copied = writes;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => { writes.push(text); },
      },
    });
  });
  await student(page);
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Fees', exact: true }).click();
  await page.getByRole('button', { name: 'Upload receipt' }).click();

  const dialog = sheet(page);
  await dialog.getByRole('button', { name: 'Copy account number' }).click();
  await expect(dialog.getByRole('button', { name: 'Copied' }).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Copy IBAN' }).click();

  const copied = await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);
  expect(copied[0]).toBe('98370114507755');
  expect(copied[1]).toMatch(/^PK\d+/);
  expect(copied[1]).not.toMatch(/\s/);
});

test('one day can change, or every week, until the deadline', async ({ page }) => {
  const errors = trackErrors(page);
  const { calls, state } = await student(page);
  // 3 PM: today's rides have gone.
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00Z'));
  await page.goto('/dashboard');
  await expect(card(page)).toContainText('Tomorrow, Thursday 10 December');
  await expect(page.getByText('5:00 PM today')).toBeVisible();
  await expect(page.getByText('10:00 AM tomorrow')).toBeVisible();
  await expect(day(page, 'Mon')).toBeDisabled();
  await expect(day(page, 'Wed')).toContainText('Closed');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'rides');

  await page.getByRole('button', { name: 'Not coming', exact: true }).click();
  await expect(card(page)).toContainText('You’re not coming');
  await shot(page, 'away');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page)).toContainText('8:30 AM');
  await expect(page.getByText('Changed back')).toBeVisible();
  await page.getByRole('button', { name: 'Not coming', exact: true }).click();
  await page.getByRole('button', { name: 'I’m coming' }).click();
  await expect(page.getByText('You’re coming tomorrow')).toBeVisible();

  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Thursday 10 December' })).toBeVisible();
  // Only their own stop; this arrival has no other.
  await expect(sheet(page).getByRole('group', { name: 'Where you get on, 1st shift' })).toContainText('Qaiser KaryanaYour stop6:40 AM');
  await expect(sheet(page).getByLabel(/^Stop,/)).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: 'Get on somewhere else' })).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: 'No changes' })).toBeDisabled();
  await shot(page, 'sheet-day');
  await sheet(page).getByRole('button', { name: /2nd shift/ }).click();
  await expect(sheet(page).getByRole('button', { name: 'Choose a stop first' })).toBeDisabled();
  await shot(page, 'sheet-stop');
  await sheet(page).getByLabel('Stop, 2nd shift').selectOption('qadir');
  await sheet(page).getByRole('button', { name: '5:30 PM' }).click();
  // The database says no: the panel stays open with the reason.
  state.problem = 'The time to change this arrival has passed.';
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'has passed' })).toBeVisible();
  state.problem = null;
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(calls.at(-1)).toEqual({ name: 'rpc/save_ride', body: { p_date: '2026-12-10', p_every: false, p_arrival: 'a2', p_stop: 'qadir', p_departure: 'd2' } });
  await expect(day(page, 'Thu')).toContainText('from Qadir Town');

  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(page.getByText('14 Dec to 18 Dec')).toBeVisible();
  await expect(page.getByRole('button', { name: 'This week' })).toBeVisible();
  await expect(day(page, 'Thu')).toContainText('8:30 AM');
  await day(page, 'Thu').click();
  await sheet(page).getByRole('button', { name: '5:30 PM' }).click();
  await sheet(page).getByRole('button', { name: 'Every Thursday' }).click();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Every Thursday is saved')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  expect(calls.at(-1)!.body).toMatchObject({ p_date: '2026-12-17', p_every: true, p_arrival: 'a1', p_departure: 'd2' });
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(day(page, 'Fri')).toContainText('Quaid-e-Azam Day');
  await expect(day(page, 'Fri')).toBeDisabled();
  await page.getByRole('button', { name: 'This week' }).click();
  await expect(page.getByRole('button', { name: 'This week' })).toHaveCount(0);
  // The one problem is the refused save above.
  expect(errors.filter((error) => !/400/.test(error))).toEqual([]);
});

test('their own stop shows alone, with a way to get on somewhere else', async ({ page }) => {
  const week = Object.fromEntries([1, 2, 3, 4, 5].map((day) => [day, { arrival_id: 'a2', stop_id: 'qadir', departure_id: 'd1' }]));
  const { calls } = await student(page, { home: QADIR, week });
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00Z'));
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(sheet(page)).toContainText('Qadir TownYour stop8:22 AM');
  await expect(sheet(page)).not.toContainText('Basti Chowk');
  await shot(page, 'sheet-own');
  await sheet(page).getByRole('button', { name: 'Get on somewhere else' }).click();
  await expect(sheet(page).getByLabel('Stop, 2nd shift')).toBeFocused();
  await sheet(page).getByLabel('Stop, 2nd shift').selectOption({ label: '8:30 AM · Basti Chowk' });
  await shot(page, 'sheet-else');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(calls.at(-1)!.body).toMatchObject({ p_date: '2026-12-10', p_every: false, p_arrival: 'a2', p_stop: 'basti' });
  await expect(day(page, 'Thu')).toContainText('from Basti Chowk');

  // Opened again it shows what was picked; another shift goes back to their own stop.
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(sheet(page).getByLabel('Stop, 2nd shift')).toHaveValue('basti');
  await sheet(page).getByRole('button', { name: /3rd shift/ }).click();
  await expect(sheet(page)).toContainText('Qadir TownYour stop9:33 AM');
});

test('after the deadline only “not coming” is left', async ({ page }) => {
  const { calls } = await student(page);
  await page.clock.setSystemTime(new Date('2026-12-09T12:00:00Z'));
  await page.goto('/dashboard');
  await expect(page.getByText('Closed at 5:00 PM')).toBeVisible();
  await shot(page, 'late');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(sheet(page)).toContainText('You’re on the 8:30 AM from Qaiser Karyana.');
  await expect(sheet(page).getByRole('button', { name: /shift/ })).toHaveCount(0);
  await sheet(page).getByRole('group', { name: 'Arrival' }).getByRole('button', { name: 'Not coming' }).click();
  await expect(sheet(page)).toContainText('You can’t change this back after you save.');
  await shot(page, 'sheet-late');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Not coming', exact: true }).click();
  await expect(sheet(page)).toContainText('you can’t undo this');
  await shot(page, 'sheet-confirm');
  await sheet(page).getByRole('button', { name: 'Keep my ride' }).click();
  expect(calls).toEqual([]);
  await page.getByRole('button', { name: 'Not coming', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Yes, not coming' }).click();
  await expect(card(page)).toContainText('You’re not coming');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'I’m coming' })).toHaveCount(0);
  // The departure is still open until 10:00 AM.
  await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeVisible();
});

test('today’s ride home shows until it leaves', async ({ page }) => {
  const { calls } = await student(page);
  await page.goto('/dashboard');
  await expect(card(page)).toContainText('Today, Wednesday 9 December');
  await expect(card(page)).toContainText('This ride has left');
  await expect(page.getByRole('button', { name: 'Change', exact: true })).toHaveCount(0);
  await shot(page, 'today');
  await page.getByRole('button', { name: 'No ride home' }).click();
  await sheet(page).getByRole('button', { name: 'Yes, not coming' }).click();
  await expect.poll(() => calls.at(-1)?.body).toMatchObject({ p_date: '2026-12-09', p_arrival: 'a1', p_stop: 'home', p_departure: null });
});

test('fees: a receipt picture or who got the cash', async ({ page }) => {
  const errors = trackErrors(page);
  const { calls, receipts } = await student(page);
  await page.goto('/dashboard');
  await page.getByRole('link', { name: /December fee/ }).click();
  await expect(page.getByRole('heading', { name: 'PKR 9,500' })).toBeVisible();
  await expect(page.getByText('8 Dec to 7 Jan')).toBeVisible();
  await expect(page.getByText('11 December')).toBeVisible();
  await expect(page.getByText('7 November 2026')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Payment history' })).toContainText('9 November · Recorded by the office');
  await shot(page, 'fees');

  await page.getByRole('button', { name: 'Upload receipt' }).click();
  await expect(sheet(page)).toContainText('98370114507755');
  await expect(sheet(page).getByRole('button', { name: 'Send receipt' })).toBeDisabled();
  const input = sheet(page).locator('input[type=file]');
  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await expect(sheet(page).getByRole('alert')).toContainText('Choose a photo');
  await input.setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(sheet(page).getByAltText('Receipt preview')).toBeVisible();
  await shot(page, 'sheet-receipt');
  await sheet(page).getByRole('button', { name: 'Send receipt' }).click();
  await expect(page.getByText('Sent to the office')).toBeVisible();
  await expect(page.getByText('Waiting for the office')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload receipt' })).toHaveCount(0);
  expect(calls[0].body.path).toMatch(/^u1\/fee-2026-12-\d+\.png$/);
  expect(calls[1]).toEqual({ name: 'fee_receipts', body: { student_id: 'u1', fee_month: '2026-12-01', amount_pkr: 9500, method: 'online', paid_to: null, paid_on: '2026-12-09', proof_path: calls[0].body.path } });
  await shot(page, 'fees-waiting');

  // The office says no: they can send it again, in cash this time.
  Object.assign(receipts[0], { status: 'rejected', review_note: 'The picture is too blurry.' });
  await page.reload();
  await expect(page.getByText('The picture is too blurry.')).toBeVisible();
  await shot(page, 'fees-refused');
  await page.getByRole('button', { name: 'Gave cash' }).click();
  await sheet(page).getByRole('button', { name: 'Driver' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Send to the office' })).toBeDisabled();
  await sheet(page).getByLabel('Driver’s name').fill('Test Driver');
  await shot(page, 'sheet-cash');
  await sheet(page).getByRole('button', { name: 'Send to the office' }).click();
  await expect(page.getByRole('region', { name: 'Payment history' })).toContainText('Cash to Test Driver (driver)');
  expect(calls.at(-1)!.body).toMatchObject({ method: 'cash', paid_to: 'Test Driver (driver)', proof_path: null });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await page.goBack();
  await expect(card(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('fees: a student with their own fee pays that', async ({ page }) => {
  const { receipts } = await student(page, { me: { own_fee: 8000 } });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Fees', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'PKR 8,000' })).toBeVisible();
  await page.getByRole('button', { name: 'Gave cash' }).click();
  await sheet(page).getByRole('button', { name: 'Hammad' }).click();
  await sheet(page).getByRole('button', { name: 'Send to the office' }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(JSON.stringify(receipts)).toContain('8000');
});

test('without ride times the page says so, and fees still work', async ({ page }) => {
  await student(page, { times: [], week: {} });
  await page.goto('/dashboard');
  await expect(page.getByText('The office is adding the ride times.')).toBeVisible();
  await shot(page, 'no-times');
  await page.getByRole('link', { name: 'Fees', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gave cash' })).toBeVisible();
});

test('the same before the database update', async ({ page }) => {
  await student(page);
  for (const table of ['ride_times', 'weekly_rides', 'day_rides']) {
    await page.route(`**/rest/v1/${table}*`, (route) => route.fulfill({ status: 404, headers: cors, json: { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` } }));
  }
  await page.goto('/dashboard');
  await expect(page.getByText('The office is adding the ride times.')).toBeVisible();
});

test('a time the office took away asks for another one', async ({ page }) => {
  await student(page, { times: TIMES.map((item) => (item.id === 'd1' ? { ...item, active: false } : item)) });
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00Z'));
  await page.goto('/dashboard');
  await expect(card(page)).toContainText('The office changed this time. Please choose again.');
  await shot(page, 'changed');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: 'Choose a departure first' })).toBeDisabled();
});

test('on a computer the tabs sit under the header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await student(page);
  await page.goto('/dashboard');
  await expect(card(page)).toBeVisible();
  expect((await page.getByRole('navigation', { name: 'Pages' }).boundingBox())!.y).toBeLessThan(80);
  await shot(page, 'computer');
  // Alerts are for the phone app.
  await expect(page.getByText('Get alerts on this phone?')).toHaveCount(0);
  await page.getByRole('button', { name: 'Account menu for Ayesha Khan' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/:3000\/$/);
});

test('deletes the account after one clear question', async ({ page }) => {
  const errors = trackErrors(page);
  let answer: 'offline' | 'refused' | 'done' = 'offline';
  let asked = 0;
  await student(page);
  await page.route('**/rest/v1/rpc/delete_my_account', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    asked += 1;
    if (answer === 'offline') return route.abort('internetdisconnected');
    return answer === 'refused' ? route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Could not find the function' }, headers: cors }) : route.fulfill({ status: 204, headers: cors });
  });
  await page.goto('/dashboard');
  await expect(card(page)).toBeVisible();
  const open = async () => {
    await page.getByRole('button', { name: 'Account menu for Ayesha Khan' }).click();
    await page.getByRole('button', { name: 'Delete my account' }).click();
  };
  await page.getByRole('button', { name: 'Account menu for Ayesha Khan' }).click();
  await shot(page, 'sheet-menu');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(sheet(page)).toContainText('Your seat ends now.');
  await expect(sheet(page)).toContainText('We keep a list of the fees you paid');
  await expect(sheet(page).getByRole('button', { name: 'Delete my account' })).toHaveCSS('color', 'rgb(255, 255, 255)');
  await shot(page, 'sheet-delete');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await sheet(page).getByRole('button', { name: 'Keep my account' }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(asked).toBe(0);

  await open();
  const button = sheet(page).getByRole('button', { name: 'Delete my account' });
  await button.click();
  await expect(sheet(page).getByRole('alert')).toHaveText('No connection. Check your internet and try again.');
  answer = 'refused';
  await button.click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Your account was not deleted. Try again, or ask us on WhatsApp.');
  await shot(page, 'sheet-delete-failed');
  answer = 'done';
  await button.click();
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByText('Your account is deleted.')).toBeVisible();
  expect((await page.context().cookies()).filter((cookie) => cookie.name.includes('auth-token'))).toEqual([]);
  await shot(page, 'deleted');
  expect(errors.filter((error) => !/ERR_INTERNET_DISCONNECTED|404/.test(error))).toEqual([]);
});

test('asks the office on WhatsApp, with their name and next ride already written', async ({ page }) => {
  await student(page);
  await page.goto('/dashboard');
  const ask = page.getByRole('main').getByRole('link', { name: 'Ask the office' });
  await expect(ask).toBeVisible();
  const link = new URL((await ask.getAttribute('href'))!);
  expect(link.host + link.pathname).toBe('wa.me/923225166580');
  expect(link.searchParams.get('text')).toMatch(/^Hi Eagles Elite, this is Ayesha Khan\. My next ride: Wednesday 9 December, arrival 8:30 AM from Qaiser Karyana, departure 2:30 PM\.\n\n$/);
});

test('departure: one tap changes the ride home for that day', async ({ page }) => {
  const errors = trackErrors(page);
  const { calls, state } = await student(page);
  // 3 PM on Wednesday: today's departure closed at 10 AM and has gone.
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00Z'));
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Departure', exact: true }).click();
  const top = page.getByRole('region', { name: 'Next departure' });
  const week = page.getByRole('region', { name: 'My departures' });
  await expect(top).toContainText('Tomorrow, Thursday 10 December');
  await expect(page.getByText('10:00 AM tomorrow')).toBeVisible();
  await expect(top.getByRole('button')).toHaveText(['2:30 PM', '5:30 PM', 'Not coming']);
  await expect(top.getByRole('button', { name: '2:30 PM' })).toHaveAttribute('aria-pressed', 'true');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'departure');

  // The time they already have isn't saved again.
  await top.getByRole('button', { name: '2:30 PM' }).click();
  expect(calls).toEqual([]);
  await top.getByRole('button', { name: '5:30 PM' }).click();
  await expect(page.getByText('Going home at 5:30 PM tomorrow')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Their arrival stays as it was.
  expect(calls.at(-1)).toEqual({ name: 'rpc/save_ride', body: { p_date: '2026-12-10', p_every: false, p_arrival: 'a1', p_stop: 'home', p_departure: 'd2' } });
  await expect(week.getByRole('button', { name: /Thu/ })).toContainText('5:30 PM');
  await shot(page, 'departure-saved');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(top.getByRole('button', { name: '2:30 PM' })).toHaveAttribute('aria-pressed', 'true');

  // Another day, from the week.
  await expect(week.getByRole('button', { name: /Wed/ })).toBeDisabled();
  await week.getByRole('button', { name: /Fri/ }).click();
  await expect(top).toContainText('Friday 11 December');
  await top.getByRole('button', { name: 'Not coming' }).click();
  await expect(page.getByText('No ride home on Friday')).toBeVisible();
  expect(calls.at(-1)!.body).toMatchObject({ p_date: '2026-12-11', p_arrival: 'a1', p_departure: null });
  await expect(week.getByRole('button', { name: /Fri/ })).toContainText('No ride home');

  // The database says no: the old time is shown again.
  state.problem = 'The time to change this departure has passed.';
  await top.getByRole('button', { name: '5:30 PM' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'has passed' })).toBeVisible();
  await expect(top.getByRole('button', { name: 'Not coming' })).toHaveAttribute('aria-pressed', 'true');

  // Rides shows the same.
  await page.getByRole('link', { name: 'Rides', exact: true }).click();
  await expect(day(page, 'Fri')).toContainText('No departure');
  expect(errors.filter((error) => !/400/.test(error))).toEqual([]);
});

test('departure: after the deadline only “no ride home” is left', async ({ page }) => {
  const { calls } = await student(page);
  // 11 AM: closed at 10 AM, leaves at 2:30 PM.
  await page.goto('/dashboard#departure');
  const top = page.getByRole('region', { name: 'Next departure' });
  await expect(top).toContainText('Today, Wednesday 9 December');
  await expect(top.getByRole('heading', { name: 'Going home at 2:30 PM' })).toBeVisible();
  await expect(top).toContainText('Closed at 10:00 AM');
  await shot(page, 'departure-closed');
  await top.getByRole('button', { name: 'No ride home' }).click();
  await expect(sheet(page)).toContainText('you can’t undo this');
  await sheet(page).getByRole('button', { name: 'Yes, no ride home' }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(calls.at(-1)!.body).toMatchObject({ p_date: '2026-12-09', p_arrival: 'a1', p_departure: null });
  // Today is done, so tomorrow comes up.
  await expect(top).toContainText('Tomorrow, Thursday 10 December');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});

test('their own van shows once the office sends it, with the driver and a delay', async ({ page }) => {
  const errors = trackErrors(page);
  await student(page, { vans: [
    { ride_date: '2026-12-09', ride_time_id: 'd1', van: '101', van_type: 'Coaster', driver: 'Driver One', phone: '03000000001', road: 'Margalla Road', late_minutes: 15 },
    { ride_date: '2026-12-10', ride_time_id: 'a1', van: '202', van_type: 'Hiace', driver: null, phone: null, road: null, late_minutes: 0 },
  ] });
  await page.goto('/dashboard');
  const van = page.getByRole('region', { name: 'Van home' });
  await expect(van).toContainText('Your van home at 2:30 PM');
  await expect(van).toContainText('101');
  await expect(van).toContainText('Coaster, Driver One, Margalla Road');
  await expect(van).toContainText('Running 15 minutes late.');
  await expect(van.getByRole('link', { name: 'Call the driver' })).toHaveAttribute('href', 'tel:03000000001');
  await expect(page.getByRole('region', { name: 'Van to the university' })).toHaveCount(0);
  await expect(card(page)).not.toContainText('The office will arrange your van home');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'van');
  await page.goto('/dashboard#departure');
  await expect(van).toContainText('101');
  await shot(page, 'van-departure');
  expect(errors).toEqual([]);
});

test('a cancelled departure moves them for that day, and each time closes on its own', async ({ page }) => {
  const own = [...TIMES.filter((time) => time.kind === 'arrival'), { ...TIMES.find((time) => time.id === 'd1')!, closes_at: '12:00:00' }, { ...TIMES.find((time) => time.id === 'd2')!, closes_at: '14:00:00' }];
  const { calls } = await student(page, { times: own, cancelled: [{ ride_date: '2026-12-09', ride_time_id: 'd1', moved_to: 'd2' }] });
  await page.goto('/dashboard#departure');
  const top = page.getByRole('region', { name: 'Next departure' });
  await expect(top).toContainText('The 2:30 PM departure is cancelled. You now go at 5:30 PM.');
  await expect(top.getByRole('button', { name: '2:30 PM' })).toHaveCount(0);
  await expect(top.getByRole('button', { name: '5:30 PM' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('2:00 PM today')).toBeVisible();
  await shot(page, 'cancelled');
  await top.getByRole('button', { name: 'Not coming' }).click();
  await expect.poll(() => calls.at(-1)?.body).toMatchObject({ p_date: '2026-12-09', p_departure: null });
});

test('an exam day has its own times: they pick again, for that day only', async ({ page }) => {
  const errors = trackErrors(page);
  const exam = { ...TIMES.find((time) => time.id === 'd1')!, id: 'x1', ride_time: '13:10:00', closes_at: null, plan_id: 'exam' };
  const { calls } = await student(page, { times: [...TIMES, exam], planDays: [{ ride_date: '2026-12-10', ride_plans: { id: 'exam', name: 'Exam' } }] });
  await page.goto('/dashboard');
  await expect(day(page, 'Thu')).toContainText('Choose again');
  await expect(day(page, 'Fri')).toContainText('2:30 PM');
  await day(page, 'Thu').click();
  await expect(sheet(page)).toContainText('Other times this day: Exam');
  await expect(sheet(page).getByRole('button', { name: 'Every Thursday' })).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: 'Choose a departure first' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.goto('/dashboard#departure');
  await page.getByRole('group', { name: 'Switch day' }).getByRole('button', { name: /Thu/ }).click();
  const top = page.getByRole('region', { name: 'Next departure' });
  await expect(top).toContainText('Other times this day: Exam. Please choose yours.');
  await expect(top.getByRole('button', { name: '2:30 PM' })).toHaveCount(0);
  await shot(page, 'exam');
  await top.getByRole('button', { name: '1:10 PM' }).click();
  await expect.poll(() => calls.at(-1)?.body).toMatchObject({ p_date: '2026-12-10', p_every: false, p_departure: 'x1' });
  await expect(top).not.toContainText('Please choose yours');
  expect(errors).toEqual([]);
});

test('only departures of their own university, at its time, with the note for their van', async ({ page }) => {
  await student(page, {
    me: { institution: 'NDU' },
    gates: [{ ride_time_id: 'd1', university: 'F8', leaves_at: '14:30:00' }, { ride_time_id: 'd1', university: 'NDU', leaves_at: '14:40:00' }, { ride_time_id: 'd2', university: 'F8', leaves_at: '17:30:00' }],
    vans: [{ ride_date: '2026-12-09', ride_time_id: 'd1', van: '101', van_type: 'Coaster', driver: null, phone: null, road: null, late_minutes: 0, note: 'Stand at gate 2' }],
  });
  await page.goto('/dashboard');
  const van = page.getByRole('region', { name: 'Van home' });
  await expect(van).toContainText('Your van home at 2:40 PM');
  await expect(van).toContainText('From the office: Stand at gate 2');
  await shot(page, 'own-time');
  await page.goto('/dashboard#departure');
  await page.getByRole('group', { name: 'Switch day' }).getByRole('button', { name: /Thu/ }).click();
  await expect(page.getByRole('group', { name: 'Departure', exact: true }).getByRole('button')).toHaveText(['2:40 PM', 'Not coming']);
});
