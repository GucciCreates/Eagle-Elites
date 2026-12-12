import { expect, test } from './fixtures';
import { horizontalOverflow, trackErrors } from './helpers';

test.describe('public site', () => {
  test('landing page shows live fares and each route opens its first payment', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your daily ride to campus, handled.');
    await expect(page.locator('#home')).toContainText('Door-to-campus vans from Islamabad, Rawalpindi and Wah Cantt,');
    const fares = page.locator('#fares');
    const airUni = fares.getByRole('button', { name: /E-9 \/ Air Uni/ });
    await expect(airUni).toContainText('Hassan Abdal');
    await expect(airUni).toContainText('PKR 11,000');
    await expect(airUni).toContainText('Full · join waitlist');
    await expect(fares.getByText('Only 3 seats left')).toBeVisible();

    await airUni.click();
    await expect(airUni).toHaveAttribute('aria-expanded', 'true');
    await fares.getByRole('switch', { name: /Air-conditioned/ }).click();
    const receipt = fares.locator('dl[aria-live="polite"]');
    await expect(receipt).toContainText('PKR 11,500'); // 11,000 + 500 AC
    await expect(receipt).toContainText('PKR 12,500'); // + 1,000 reservation
    await expect(fares.getByRole('link', { name: 'Join the waitlist' })).toBeVisible(); // r3 is full

    // The office's times: general ones for Air Uni; NUST also gets its own 6:30.
    await expect(fares).toContainText('7:10 AM · 8:40 AM');
    await expect(fares).toContainText('4:30 PM');
    await expect(fares).not.toContainText('6:30 AM');
    await fares.getByRole('button', { name: /H-11 \/ NUST/ }).click();
    await expect(fares).toContainText('6:30 AM · 7:10 AM · 8:40 AM');
    await expect(fares.getByRole('link', { name: /Ask about my stop/ })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('area search answers instantly with the route, fare and seats', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByLabel('Is my area covered?').fill('b17');
    const hero = page.locator('#home');
    await expect(hero.getByText(/Yes, we pick up at/)).toContainText('B-17 MultiGardens');
    await expect(hero.getByText('Rawalpindi → H-11 / NUST')).toBeVisible();
    await expect(hero.getByRole('link', { name: /^Reserve/ }).first()).toHaveAttribute('href', '/auth/signup');
    // The example chat switches to that route's campus.
    await expect(hero.getByText('Van to H-11 / NUST').first()).toBeAttached();
    expect(errors).toEqual([]);
  });

  test('area search offers to request a new stop', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Is my area covered?').fill('Lahore');
    await expect(page.getByText(/isn.t on our list yet/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ask for a stop here' })).toHaveAttribute('href', /wa\.me\/.*Lahore/);
    // The areas we do serve are one tap away.
    await page.locator('#home').getByRole('button', { name: 'B-17 MultiGardens' }).click();
    await expect(page.getByText(/Yes, we pick up at/)).toContainText('B-17 MultiGardens');
  });

  test('campus pages list the routes to that campus', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/campus/nust');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your daily ride to NUST, handled.');
    await expect(page.getByRole('heading', { name: 'Fares to NUST' })).toBeVisible();
    // Only the NUST route, with its first payment and the office's times.
    const fares = page.locator('#campus-fares');
    await expect(fares.getByRole('button', { name: /H-11 \/ NUST/ })).toBeVisible();
    await expect(fares.getByRole('button', { name: /Air Uni/ })).toHaveCount(0);
    await expect(fares.locator('dl[aria-live="polite"]')).toContainText('PKR 9,000'); // 8,000 + 1,000 reservation
    await expect(fares).toContainText('6:30 AM');
    // Other campuses, not this one.
    await expect(page.getByRole('link', { name: /Air University/ })).toBeVisible();
    await expect(page.locator('#campuses-title + ul').getByRole('link', { name: /^NUST/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the portal can be added to the home screen', async ({ request }) => {
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ start_url: '/dashboard', display: 'standalone' });
  });

  test('demo opens without touching the real session', async ({ page }) => {
    await page.goto('/auth/login');
    await page.getByRole('button', { name: 'Try the demo' }).click();
    await expect(page).toHaveURL(/\/demo$/);
    await expect(page.getByText(/viewing a demo with sample data/)).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  });

  test('demo rider can mark a day as not riding', async ({ page }) => {
    await page.goto('/demo');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'My week' }).click();
    const days = page.getByRole('region', { name: /Days you won.t ride/ });
    await expect(days).toBeVisible();
    const first = days.getByRole('list', { name: 'Next two weeks' }).getByRole('button').nth(1);
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status').filter({ hasText: 'Not riding on' })).toBeVisible();
  });

  test('demo rider picks next week\'s times in My rides', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'My week' }).click();
    const rides = page.getByRole('region', { name: 'My rides' });
    await expect(rides).toBeVisible();
    await rides.getByRole('button', { name: 'Next week' }).click();
    // Saturday isn't set in the demo: add it.
    await rides.getByRole('button', { name: /^Add a ride on / }).click();
    const pickup = rides.locator('select[id^="pickup-"]').last();
    await pickup.selectOption({ label: '9:50 AM' });
    await rides.locator('select[id^="return-"]').last().selectOption({ label: '5:20 PM' });
    await rides.getByRole('button', { name: 'Add this ride' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'added: pickup 9:50 AM, return 5:20 PM' })).toBeVisible();
    // Change Monday's return as often as needed.
    await rides.getByRole('button', { name: /^Change Mon/ }).click();
    await rides.locator('select[id^="return-"]').first().selectOption({ label: '12:20 PM' });
    await rides.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'updated' })).toBeVisible();
    await expect(rides.getByText(/Pickup times close at 9:00 PM the day before/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo home shows the live trip, the fee banner and tomorrow', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await expect(page.getByRole('heading', { name: 'Hi, Ayesha' })).toBeVisible();
    await expect(page.getByRole('button', { name: /fee is late/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Coming up' }).getByText('Tomorrow')).toBeVisible();
    await page.getByRole('button', { name: /fee is late/ }).click();
    await expect(page.getByRole('region', { name: 'Fee status' })).toBeVisible();
    await page.getByRole('button', { name: 'Send payment receipt' }).click();
    await expect(page.getByLabel('Transaction ID')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo home keeps the whole record in one card', async ({ page }) => {
    await page.goto('/demo');
    const record = page.getByRole('region', { name: 'My record' });
    await expect(record.getByText('clean rides in a row')).toBeVisible();
    await expect(record.getByText('Last month:')).toHaveCount(0);
    await record.getByRole('button', { name: 'See details' }).click();
    await expect(record.getByText(/Last month: 38 rides/)).toBeVisible();
    await expect(record.getByText(/No strikes in the last 30 days/)).toBeVisible();
    await record.getByRole('button', { name: 'Rules' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('demo My week puts My rides first, then days off, class days and extra days', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'My week' }).click();
    await expect(page.getByRole('heading', { name: 'Need an extra day?' })).toBeVisible();
    expect(await page.locator('main h2').allTextContents()).toEqual(['My rides', "Days you won't ride", 'Away for longer?', 'Class days', 'Need an extra day?']);
  });

  test('demo Me tab keeps to settings and asks why someone is leaving', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Me', exact: true }).click();
    // The ride record is on Home, once.
    await expect(page.getByRole('heading', { name: 'Need help?' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My record' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Leaving Eagle Elites?' }).click();
    const sheet = page.getByRole('dialog', { name: 'Leaving Eagle Elites?' });
    await sheet.getByRole('radio', { name: 'Too expensive' }).click();
    await sheet.getByRole('button', { name: 'Tell the office' }).click();
    await expect(page.getByText(/Thanks for telling us/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo Home shows the live van, the driver and SOS; My week takes an extra-day request', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await expect(page.getByRole('button', { name: /Safety and SOS/ })).toBeVisible();
    if ((await page.getByText('No ride today').count()) === 0) {
      await expect(page.getByRole('heading', { name: 'Where’s my van' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Your driver: Imran' })).toBeVisible();
    }
    await page.getByRole('button', { name: /Safety and SOS/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Safety and SOS' });
    await expect(sheet.getByRole('link', { name: /Rescue 1122/ })).toBeVisible();
    await sheet.getByRole('radio', { name: 'Unsafe driving' }).click();
    await sheet.getByRole('button', { name: 'Send report' }).click();
    await expect(page.getByText('Report sent privately to the office.')).toBeVisible();
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: /week/i }).click();
    await page.getByRole('heading', { name: 'Need an extra day?' }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await page.getByRole('dialog', { name: 'Ask for an extra day' }).getByRole('button', { name: 'Ask for this day' }).click();
    await expect(page.getByText('Waiting for a free seat')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo rider can pause their seat', async ({ page }) => {
    await page.goto('/demo');
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'My week' }).click();
    const pause = page.getByRole('region', { name: 'Away for longer?' });
    await pause.getByRole('button', { name: 'Pause my seat' }).click();
    const sheet = page.getByRole('dialog', { name: 'Pause my seat' });
    await expect(sheet.getByText(/7 days · back on/)).toBeVisible();
    await sheet.getByRole('button', { name: 'Pause my seat' }).click();
    await expect(pause.getByText(/7 days/)).toBeVisible();
    await expect(pause.getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  test('landing page does not download the sign-in SDK before it loads', async ({ page }) => {
    let loaded = false;
    const early: Promise<string>[] = [];
    page.on('load', () => { loaded = true; });
    page.on('response', (response) => {
      if (!loaded && response.url().endsWith('.js')) early.push(response.text().catch(() => ''));
    });
    await page.goto('/', { waitUntil: 'load' });
    const scripts = await Promise.all(early);
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.some((source) => source.includes('GoTrueClient')), 'Supabase SDK loaded before the landing page finished').toBe(false);
  });

  test('an expired email link explains itself on the login page', async ({ page }) => {
    await page.goto('/auth/confirm?token_hash=&type=signup');
    await expect(page).toHaveURL(/\/auth\/login$/);
    await expect(page.getByText(/email link has expired or was already used/)).toBeVisible();
  });

  test('a sign-in code that lands on the home page is passed on, not dropped', async ({ page }) => {
    await page.goto('/?code=not-a-real-code');
    // The code is handed to the sign-in route, which reports that it failed.
    await expect(page).toHaveURL(/\/auth\/login$/);
    await expect(page.getByText(/Google sign-in didn’t finish/)).toBeVisible();
  });

  test('unknown pages show the not-found screen', async ({ page }) => {
    const response = await page.goto('/this-page-does-not-exist');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: /isn’t here/ })).toBeVisible();
  });
});

test.describe('phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const path of ['/', '/campus/nust', '/auth/login', '/auth/signup', '/demo']) {
    test(`${path} has no sideways scrolling`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
});
