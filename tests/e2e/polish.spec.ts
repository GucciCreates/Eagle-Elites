import fs from 'node:fs';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

test.describe('daylight landing page', () => {
  test('shows the student’s Rides page on a phone, on desktop', async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto('/');
    const preview = page.getByRole('img', { name: /^Example of the student app/ });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('Be at Qaiser Karyana by 6:40 AM');
    await expect(preview).toContainText('Not coming');
    expect(errors).toEqual([]);
  });

  test('expands extra FAQ questions on demand', async ({ page }) => {
    await page.goto('/');
    const faq = page.locator('#faq');
    const toggle = faq.getByRole('button', { name: /Show 6 more questions/ });
    await expect(toggle).toBeVisible();
    await expect(faq.locator('summary', { hasText: 'What vehicles do you use?' })).toBeHidden();
    await toggle.click();
    await expect(faq.locator('summary', { hasText: 'What vehicles do you use?' })).toBeVisible();
    await expect(faq.getByRole('button', { name: 'Show fewer questions' })).toBeVisible();
  });

  test('campus cards display real university logos', async ({ page }) => {
    await page.goto('/campus/bahria-university');
    const logos = page.locator('#campuses-title + ul img[src^="/institutions/"]');
    await expect(logos).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const naturalWidth = await logos.nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth);
      expect(naturalWidth).toBeGreaterThan(0);
    }
  });

  test('fits cleanly on phones without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('#fares')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test('the fleet section shows three vehicles with no AC add-on on public pages', async ({ page }) => {
  await page.goto('/');
  const fleet = page.locator('#fleet');
  await expect(fleet.getByRole('heading', { level: 3 })).toHaveText(['Coaster', 'Toyota Hiace', 'Mercedes Panther']);
  await expect(fleet).toContainText('27–28 seats');
  await expect(fleet.getByText('17–18 seats')).toHaveCount(2);
  await expect(fleet).not.toContainText('AC upgrade');
  await expect(page.locator('#fares')).not.toContainText('AC upgrade');
});

test('the golden bar runs while a page opens, then leaves', async ({ page }) => {
  await page.goto('/');
  const bar = page.locator('.ee-route-bar');
  await expect(bar).toHaveAttribute('data-state', 'done');
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    new MutationObserver(() => seen.push(document.querySelector('.ee-route-bar')!.getAttribute('data-state')!)).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
  });
  await page.locator('#fares label').filter({ hasText: 'H-11 / NUST' }).click();
  await page.getByRole('link', { name: 'About rides to NUST' }).click();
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

test('the emails keep the parts Supabase fills in, and nothing mail apps strip', () => {
  const read = (name: string) => fs.readFileSync(`docs/emails/${name}.html`, 'utf8');
  expect(read('confirm-signup')).toContain('{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email');
  expect(read('confirm-signup')).toContain('{{ .Token }}');
  expect(read('reset-password')).toContain('{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery');
  expect(read('invite-driver')).toContain('{{ .SiteURL }}/driver/reset-password?token_hash={{ .TokenHash }}&amp;type=invite');
  for (const name of fs.readdirSync('docs/emails').map((file) => file.replace('.html', ''))) expect(read(name)).not.toMatch(/<style|<script|class=|display:\s*flex|ConfirmationURL/);
});

test('a new driver’s invitation link opens “set a password”, and so does a reset link', async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  const user = { id: 'd9', aud: 'authenticated', role: 'authenticated', email: 'driver@example.test', user_metadata: {}, app_metadata: {}, created_at: '2026-12-09T05:00:00Z' };
  await page.route('**/auth/v1/verify*', (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    return body.token_hash === 'good'
      ? route.fulfill({ json: { access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, refresh_token: 'r', user } })
      : route.fulfill({ status: 403, json: { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' } });
  });
  await page.goto('/driver/reset-password?token_hash=good&type=invite');
  await expect(page.getByRole('heading', { name: 'Set a new driver password' })).toBeVisible();
  expect(sent.at(-1)).toMatchObject({ token_hash: 'good', type: 'invite' });

  await page.goto('/auth/reset-password?token_hash=good&type=recovery');
  await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
  expect(sent.at(-1)).toMatchObject({ token_hash: 'good', type: 'recovery' });

  await page.goto('/auth/reset-password?token_hash=old&type=recovery');
  await expect(page.getByText(/invalid or has expired/)).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
});

// The smallest phones still in use, and text set large in the phone's settings.
for (const size of [100, 130]) {
  test(`a 320-wide phone shows everything with text at ${size}%`, async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript((percent) => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${percent}%`; }), size);
    const inside = async (name: RegExp) => {
      const box = (await page.getByRole('button', { name }).or(page.getByRole('link', { name })).first().boundingBox())!;
      expect(box.x + box.width, String(name)).toBeLessThanOrEqual(320);
    };
    await page.goto('/');
    await inside(/open menu/i);
    await inside(/reserve seat on this route/i);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/tiny-home-${size}.png` });
    await page.goto('/auth/login');
    await inside(/^log in$/i);
    await signIn(context);
    const me = { id: 'u1', full_name: 'Ayesha Khan', role: 'student', status: 'incomplete', payment_reference: 'EE-7K3P9' };
    await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: (route.request().headers().accept ?? '').includes('vnd.pgrst.object') ? me : [me], headers: { 'Access-Control-Allow-Origin': '*' } }));
    await page.goto('/onboarding/profile');
    const steps = page.getByRole('navigation', { name: 'Onboarding progress' });
    await expect(steps).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/tiny-steps-${size}.png` });
    expect(await steps.evaluate((nav) => nav.scrollWidth - nav.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
