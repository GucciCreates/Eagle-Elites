import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, trackErrors } from './helpers';

test.describe('public site', () => {
  test('landing page shows live fares, and picking a route shows its monthly total', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your daily ride to campus, handled.');
    await expect(page.locator('#home')).toContainText('Door-to-campus vans from Islamabad, Rawalpindi and Wah Cantt,');
    const fares = page.locator('#fares');
    const airUni = fares.getByRole('radio', { name: /E-9 \/ Air Uni/ });
    const airCard = fares.locator('label').filter({ hasText: 'E-9 / Air Uni' });
    await expect(airCard).toContainText('Hassan Abdal');
    await expect(airCard).toContainText('PKR 11,000');
    await expect(airCard).toContainText('Full · join waitlist');
    // Seat counts stay private.
    await expect(page.locator('body')).not.toContainText(/seats? (left|open)/);

    await airCard.click();
    await expect(airUni).toBeChecked();
    await expect(fares.getByRole('switch')).toHaveCount(0);
    const receipt = fares.locator('dl[aria-live="polite"]');
    await expect(receipt).toContainText('PKR 11,000');
    await expect(fares).toContainText('PKR 1,000 reserves your seat')
    await expect(fares.getByRole('link', { name: 'Join the waitlist' })).toBeVisible(); // r3 is full

    // The office's times: general ones for Air Uni; NUST also gets its own 6:30.
    await expect(fares).toContainText('7:10 AM · 8:40 AM');
    await expect(fares).toContainText('4:30 PM');
    await expect(fares).not.toContainText('6:30 AM');
    await fares.locator('label').filter({ hasText: 'H-11 / NUST' }).click();
    await expect(fares).toContainText('6:30 AM · 7:10 AM · 8:40 AM');
    await expect(fares.getByRole('link', { name: /Ask about my stop/ })).toBeVisible();
    await expect(fares.getByRole('link', { name: /Reserve seat on this route/ })).toHaveAttribute('href', '/auth/signup');

    // Each campus is listed once: the pass links to its page, and campuses without a route still show.
    await expect(page.locator('#campuses-title')).toHaveCount(0);
    await expect(fares.getByRole('link', { name: 'About rides to NUST' })).toHaveAttribute('href', '/campus/nust');
    await expect(fares.getByRole('link', { name: 'Bahria University' })).toHaveAttribute('href', '/campus/bahria-university');

    expect(errors).toEqual([]);
  });

  test('area search answers instantly with the route, fare and seats', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByLabel('Is my area covered?').fill('b17');
    const hero = page.locator('#home');
    const match = hero.getByRole('listitem').filter({ hasText: 'B-17 MultiGardens' });
    await expect(match).toContainText('Covered · morning 6:30 AM, 7:10 AM, 8:40 AM');
    await expect(match).toContainText('H-11 / NUST');
    await expect(match).toContainText('PKR 8,000');
    await expect(match).not.toContainText(/seats? left/);
    await expect(match.getByRole('link', { name: 'Book this route' })).toHaveAttribute('href', '/auth/signup');
    // An area we serve that isn't tied to a route yet still gets a fare and a way to book.
    await page.getByLabel('Is my area covered?').fill('Br 1–3');
    await expect(hero.getByText('Covered · we pick up here')).toBeVisible();
    await expect(hero.getByRole('link', { name: 'Ask about my stop' })).toHaveAttribute('href', /wa\.me\/.*Wah%20Cantt/);
    expect(errors).toEqual([]);
  });

  test('area search offers to request a new stop', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Is my area covered?').fill('Lahore');
    await expect(page.getByText(/isn.t on our list yet/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ask for a stop here' })).toHaveAttribute('href', /wa\.me\/.*Lahore/);
    // The areas we do serve are one tap away.
    await page.locator('#home').getByRole('button', { name: 'B-17 MultiGardens' }).click();
    await expect(page.locator('#home').getByRole('listitem')).toContainText('B-17 MultiGardens');
  });

  test('campus pages list the routes to that campus', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/campus/nust');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your daily ride to NUST, handled.');
    await expect(page.getByRole('heading', { name: 'Fares to NUST' })).toBeVisible();
    // Only the NUST route, with its fee and the office's times.
    const fares = page.locator('#campus-fares');
    await expect(fares.getByRole('radio', { name: /H-11 \/ NUST/ })).toBeChecked();
    await expect(fares.getByRole('radio', { name: /Air Uni/ })).toHaveCount(0);
    await expect(fares.locator('dl[aria-live="polite"]')).toContainText('PKR 8,000');
    await expect(fares).toContainText('6:30 AM');
    // Other campuses, not this one.
    await expect(page.getByRole('link', { name: /Air University/ })).toBeVisible();
    await expect(page.locator('#campuses-title + ul').getByRole('link', { name: /^NUST/ })).toHaveCount(0);
    // How many routes go to each campus and when, from the same data.
    await page.goto('/campus/bahria-university');
    await expect(page.locator('#campuses-title + ul').getByRole('link', { name: /^NUST/ })).toContainText('1 route · 6:30 – 8:40 AM');
    expect(errors).toEqual([]);
  });

  test('the portal can be added to the home screen', async ({ request }) => {
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ start_url: '/dashboard', display: 'standalone' });
  });

  test('demo opens without touching the real session', async ({ page }) => {
    // Not linked from the login page: real students never land on sample data.
    await page.goto('/auth/login');
    await expect(page.getByRole('button', { name: 'Try the demo' })).toHaveCount(0);
    await page.goto('/demo');
    await expect(page.getByText(/viewing a demo with sample data/)).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  });

  const openTab = (page: Page, name: 'Home' | 'Book' | 'Fees' | 'Me') => page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name, exact: true }).click();

  test('demo rider marks one day as not riding, and can stop a weekday from now on', async ({ page }) => {
    await page.goto('/demo');
    await openTab(page, 'Book');
    await page.getByRole('button', { name: /^Fri 11 Dec:/ }).click();
    const day = page.getByRole('region', { name: 'Fri 11 Dec' });
    await day.getByRole('button', { name: 'Not riding' }).click();
    const sheet = page.getByRole('dialog', { name: 'Not riding on Fri 11 Dec' });
    await expect(sheet.getByRole('button', { name: 'Every Friday from now on' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Only this day' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Not riding on Fri 11 Dec' })).toBeVisible();
    await expect(day.getByRole('button', { name: 'I’m riding' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fri 18 Dec: pickup 7:15 AM' })).toBeVisible();
  });

  test('demo rider books the whole semester in three steps', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await page.getByRole('region', { name: 'Coming up' }).getByRole('button', { name: 'Book a ride' }).click();
    await expect(page.getByRole('heading', { name: 'Which days do you ride?' })).toBeVisible();
    // This week's times are already filled in: only Wednesday changes.
    await page.getByRole('button', { name: /^Wednesday .*Change$/ }).click();
    await page.getByLabel('Pickup').selectOption({ label: '9:50 AM' });
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('radio', { name: /^Semester/ })).toBeChecked();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('No ride on these days')).toBeVisible();
    // The other Wednesday is the holiday.
    await expect(page.getByText('New times on 1 day you already booked: Wed 23 Dec')).toBeVisible();
    await expect(page.getByText('Your monthly fee stays the same. You can change any day later.')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByRole('status').filter({ hasText: /^Booked until/ })).toBeVisible();
    await openTab(page, 'Home');
    await expect(page.getByRole('region', { name: 'Coming up' }).getByText(/^Booked until \w{3} \d+ Mar$/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo rider changes one day, or that weekday from now on', async ({ page }) => {
    await page.goto('/demo');
    await openTab(page, 'Book');
    await page.getByRole('button', { name: /^Mon 14 Dec:/ }).click();
    await page.getByRole('button', { name: 'Change Mon 14 Dec' }).click();
    const sheet = page.getByRole('dialog', { name: 'Mon 14 Dec' });
    await sheet.getByLabel('Pickup').selectOption({ label: '9:50 AM' });
    await sheet.getByRole('button', { name: 'Only this day' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Mon 14 Dec changed' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Mon 14 Dec' })).toContainText('9:50 AM');
    await page.getByRole('button', { name: /^Mon 21 Dec:/ }).click();
    await expect(page.getByRole('region', { name: 'Mon 21 Dec' })).not.toContainText('9:50 AM');
    await expect(page.getByText(/close at 9:00 PM the day before/)).toBeVisible();
  });

  test('demo home shows the live trip, tomorrow and the fee', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await expect(page.getByRole('heading', { name: 'Good morning, Ayesha' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Where’s my van' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Coming up' }).getByText('Tomorrow')).toBeVisible();
    await page.getByRole('button', { name: /^Monthly fee/ }).click();
    await expect(page.getByRole('region', { name: 'Fee status' })).toBeVisible();
    await page.getByRole('button', { name: 'Submit fee' }).click();
    await expect(page.getByLabel('Transaction ID')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo Me keeps the whole record in one card, and the driver’s checks', async ({ page }) => {
    await page.goto('/demo');
    await openTab(page, 'Me');
    const record = page.getByRole('region', { name: 'My record' });
    await expect(record.getByText('clean rides in a row')).toBeVisible();
    await expect(record.getByText('Last month:')).toHaveCount(0);
    await record.getByRole('button', { name: 'See details' }).click();
    await expect(record.getByText(/Last month: 38 rides.*score 90/)).toBeVisible();
    await expect(record.getByText(/No points lost/)).toBeVisible();
    await record.getByRole('button', { name: 'Rules' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Your driver: Imran' })).toBeVisible();
  });

  test('demo Me asks why someone is leaving', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await openTab(page, 'Me');
    await expect(page.getByRole('heading', { name: 'Need help?' })).toBeVisible();
    await page.getByRole('button', { name: 'Leaving Eagles Elite?' }).click();
    const sheet = page.getByRole('dialog', { name: 'Leaving Eagles Elite?' });
    await sheet.getByRole('radio', { name: 'Too expensive' }).click();
    await sheet.getByRole('button', { name: 'Tell the office' }).click();
    await expect(page.getByText(/Thanks for telling us/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo Home has SOS and private reports; Book takes an extra-day request', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/demo');
    await page.getByRole('button', { name: /Safety and SOS/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Safety and SOS' });
    await expect(sheet.getByRole('link', { name: /Rescue 1122/ })).toBeVisible();
    await sheet.getByRole('radio', { name: 'Unsafe driving' }).click();
    await sheet.getByRole('button', { name: 'Send report' }).click();
    await expect(page.getByText('Report sent privately to the office.')).toBeVisible();
    await openTab(page, 'Book');
    await page.getByRole('heading', { name: 'Need an extra day?' }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await page.getByRole('dialog', { name: 'Ask for an extra day' }).getByRole('button', { name: 'Ask for this day' }).click();
    await expect(page.getByText('Waiting for a free seat')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('demo rider can pause their seat, or stop their rides', async ({ page }) => {
    await page.goto('/demo');
    await openTab(page, 'Book');
    const away = page.getByRole('region', { name: 'Away for longer?' });
    await away.getByRole('button', { name: /Pause seat for exams/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Pause my seat' });
    await expect(sheet.getByText(/7 days · back on/)).toBeVisible();
    await sheet.getByRole('button', { name: 'Pause my seat' }).click();
    await expect(away.getByText(/7 days/)).toBeVisible();
    await expect(away.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await away.getByRole('button', { name: 'Stop my rides' }).click();
    await page.getByRole('dialog', { name: 'Stop my rides' }).getByRole('button', { name: /^Stop from/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /ride days taken away/ })).toBeVisible();
    // Today's ride has closed for changes, so it stays.
    await expect(page.getByRole('heading', { name: 'Booked: Wed 9 Dec' })).toBeVisible();
  });

  test('landing page keeps its business and FAQ data for search engines', async ({ page }) => {
    await page.goto('/');
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? '{}');
    expect(data['@graph'].map((item: { '@type': string }) => item['@type'])).toEqual(['LocalBusiness', 'FAQPage']);
    expect(data['@graph'][0].priceRange).toMatch(/From PKR\s8,000/);
    // Every question in the data is on the page.
    for (const question of data['@graph'][1].mainEntity) await expect(page.locator('#faq summary', { hasText: question.name })).toHaveCount(1);
  });

  test('the closing card offers Google and email, without loading the sign-in SDK early', async ({ page }) => {
    await page.goto('/');
    const card = page.locator('section[aria-labelledby="final-title"]');
    await expect(card.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Sign up with email' })).toHaveAttribute('href', '/auth/signup');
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
    await expect(page.getByRole('heading', { name: /isn’t on our route/ })).toBeVisible();
  });
});

test.describe('phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the bottom bar offers Reserve, and steps aside at the receipt', async ({ page }) => {
    await page.goto('/');
    const bar = page.getByRole('link', { name: 'Chat with us on WhatsApp' });
    await expect(bar).toBeInViewport();
    await page.locator('#fares').getByRole('link', { name: /Reserve seat on this route/ }).scrollIntoViewIfNeeded();
    await expect(bar).not.toBeInViewport();
  });

  for (const path of ['/', '/campus/nust', '/auth/login', '/auth/signup', '/demo']) {
    test(`${path} has no sideways scrolling`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test('every page refuses to be shown inside another site, and keeps the camera off', async ({ request }) => {
  for (const path of ['/', '/auth/login', '/driver/login', '/manifest.webmanifest']) {
    const headers = (await request.get(path)).headers();
    expect([path, headers['x-frame-options'], headers['content-security-policy'], headers['x-content-type-options'], headers['permissions-policy']]).toEqual([
      path, 'DENY', "frame-ancestors 'none'", 'nosniff', 'camera=(), microphone=(), geolocation=(self)',
    ]);
  }
});

test('links to the old website lead to the closest page here', async ({ request }) => {
  for (const [from, to] of [
    ['/book-a-seat', '/auth/signup'],
    ['/pricing', '/#fares'],
    ['/pick-drop-h-11-sector', '/#fares'],
    ['/pick-drop-f-6-f-7-blue-area', '/#fares'],
    ['/routes/nust-h-12-sector-route', '/campus/nust'],
    ['/routes/cpe-institute-route', '/#fares'],
    ['/eets_faq/do-you-offer-any-discount-for-siblings', '/#faq'],
    ['/wedding-transport', '/#contact'],
    ['/about', '/'],
  ]) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(307);
    expect(response.headers().location, from).toBe(to);
  }
  expect((await request.get('/pricing/')).status()).toBe(200);
});
