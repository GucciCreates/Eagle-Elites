import { expect, test } from './fixtures';
import { horizontalOverflow, trackErrors } from './helpers';
import { PRIVACY } from '../../lib/public/privacy';

test.describe('public site', () => {
  test('landing page shows live fares, and picking a route shows its monthly total', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Your daily ride to campus, handled.');
    await expect(page.locator('#home')).toContainText('Daily vans to campus from Islamabad, Rawalpindi and Wah Cantt.');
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

  test('the privacy policy says who we are, what is kept and how to be deleted', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Privacy' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
    await expect(page.getByText('“We” means Eagles Elite Transport Service (SMC-Private) Limited.')).toBeVisible();
    // Google Play gets this address for deleting an account.
    await page.goto('/privacy#delete');
    await expect(page.getByRole('heading', { name: 'Delete your account' })).toBeInViewport();
    await expect(page.locator('#delete')).toContainText('tap your initials at the top and choose “Delete my account”');
    await expect(page.locator('#delete').getByRole('link', { name: 'an email' })).toHaveAttribute('href', /^mailto:.+subject=Delete/);
    // Until the owner has decided the open parts, it says so and stays out of Google.
    expect(await page.getByText('Draft.', { exact: true }).count()).toBe(PRIVACY.draft ? 1 : 0);
    expect(await page.locator('meta[name=robots][content*=noindex]').count()).toBe(PRIVACY.draft ? 1 : 0);
  });

  for (const path of ['/', '/campus/nust', '/privacy', '/auth/login', '/auth/signup']) {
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

test('the old demo link goes home', async ({ request }) => {
  const response = await request.get('/demo', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe('/');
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

test('the website promises only what the student app does', async ({ page }) => {
  for (const path of ['/', '/campus/nust', '/auth/login', '/auth/signup']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // The whole page, with the closed answers and the description Google shows.
    const words = await page.evaluate(() => `${document.body.textContent} ${document.querySelector('meta[name=description]')?.getAttribute('content')}`);
    expect(words, path).not.toMatch(/live (van|GPS|track)|track the van|on the map|driver named|named driver|door-to-campus|help desk|WhatsApp (reminder|alert)|boarding logged/i);
  }
});
