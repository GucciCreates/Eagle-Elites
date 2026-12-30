import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
const USER = { id: 'u9', aud: 'authenticated', role: 'authenticated', email: 'ali@gmail.com', user_metadata: { full_name: 'Ali Raza' }, app_metadata: {}, identities: [{ id: 'x' }], created_at: '2026-12-09T05:00:00Z' };
const SESSION = { access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, refresh_token: 'r', user: USER };

/** Someone who is not from the office, not a driver, and whose own row is `profile`. */
async function person(page: Page, profile: Record<string, unknown> | null, saves: (() => number)[] = []) {
  const made: unknown[] = [];
  await page.route(/\/rest\/v1\/(admin_users|drivers)\b/, (route) => route.fulfill({ json: [], headers: cors }));
  await page.route('**/rest/v1/profiles*', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    if (route.request().method() === 'POST') {
      made.push(route.request().postDataJSON());
      const status = saves.shift()?.() ?? 201;
      return route.fulfill({ status, json: status === 201 ? [] : { message: 'denied' }, headers: cors });
    }
    const single = (route.request().headers().accept ?? '').includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? profile : profile ? [profile] : [], headers: cors });
  });
  return made;
}
const signUpForm = async (page: Page, email: string, password = 'blue-van-7') => {
  await page.goto('/auth/signup');
  await page.getByLabel('Full name').fill('Ali Raza');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Create password').fill(password);
};
const create = (page: Page) => page.getByRole('button', { name: /Create account/ });

test.beforeEach(({ page }) => page.setViewportSize({ width: 390, height: 844 }));

test('a misspelled email is questioned once, then fixed or kept', async ({ page }) => {
  const asked: string[] = [];
  await page.route('**/auth/v1/signup*', (route) => {
    asked.push(route.request().postDataJSON().email);
    return route.fulfill({ json: USER, headers: cors });
  });
  await signUpForm(page, 'ali@gmial.com');
  await page.getByLabel('Create password').press('Enter');
  await expect(page.getByText('Did you mean ali@gmail.com?')).toBeVisible();
  expect(asked).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Yes, fix it' }).click();
  await expect(page.getByLabel('Email')).toHaveValue('ali@gmail.com');
  await page.getByLabel('Email').fill('ali@gmai.com');
  await create(page).click();
  await page.getByRole('button', { name: 'No, mine is right' }).click();
  await create(page).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(asked).toEqual(['ali@gmai.com']);

  // Still there after a look in the inbox, and easy to leave.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByText('ali@gmai.com')).toBeVisible();
  await page.getByRole('button', { name: 'Use a different email' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
});

test('an easy password is refused before anything is sent', async ({ page }) => {
  let asked = 0;
  await page.route('**/auth/v1/signup*', (route) => { asked += 1; return route.fulfill({ json: USER, headers: cors }); });
  await signUpForm(page, 'ali@gmail.com', '12345678');
  await create(page).click();
  await expect(page.getByText('That password is too easy to guess. Please choose a different one.')).toBeVisible();
  expect(asked).toBe(0);
});

test('an email that already has an account leads to logging in with it', async ({ page }) => {
  await page.route('**/auth/v1/signup*', (route) => route.fulfill({ status: 422, json: { code: 422, error_code: 'user_already_exists', msg: 'User already registered' }, headers: cors }));
  await signUpForm(page, 'ali@gmail.com');
  await create(page).click();
  await page.getByRole('link', { name: 'Log in with this email' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('ali@gmail.com');
  // The address stays out of the address bar, and follows to "Forgot password?" too.
  expect(page.url()).not.toContain('ali');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('ali@gmail.com');
  expect(page.url()).not.toContain('ali');
});

test('when the last part of signing up fails, trying again finishes it', async ({ page }) => {
  let asked = 0;
  await page.route('**/auth/v1/signup*', (route) => { asked += 1; return route.fulfill({ json: SESSION, headers: cors }); });
  const made = await person(page, null, [() => 500, () => 201]);
  await signUpForm(page, 'ali@gmail.com');
  await create(page).click();
  await expect(page.getByText(/couldn’t finish setting up your account/)).toBeVisible();
  const next = page.waitForRequest((request) => request.url().includes('/onboarding/profile'));
  await create(page).click();
  await next;
  // One account, and its row asked for twice.
  expect(asked).toBe(1);
  expect(made).toHaveLength(2);
  expect(made[1]).toMatchObject({ id: 'u9', full_name: 'Ali Raza', role: 'student', status: 'incomplete' });
});

test('a wrong password points to Google, and Google is remembered', async ({ page }) => {
  await page.route('**/auth/v1/token*', (route) => route.fulfill({ status: 400, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, headers: cors }));
  await page.goto('/auth/login');
  await page.getByLabel('Email').fill('ali@gmail.com');
  await page.getByLabel('Password', { exact: true }).fill('not-the-one');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText(/don’t match/)).toBeVisible();
  await expect(page.getByText('Did you join with Google? Then use this button.')).toBeVisible();
  await page.route('**/auth/v1/authorize*', (route) => route.abort());
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.goto('/auth/login');
  await expect(page.getByText('You used Google last time.')).toBeVisible();
});

test('an account whose email was never confirmed can type the code while logging in', async ({ page }) => {
  await page.route('**/auth/v1/token*', (route) => route.fulfill({ status: 400, json: { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' }, headers: cors }));
  await page.goto('/auth/login');
  await page.getByLabel('Email').fill('ali@gmail.com');
  await page.getByLabel('Password', { exact: true }).fill('blue-van-7');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByLabel(/code/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resend confirmation email' })).toBeVisible();
});

for (const path of ['/auth/login', '/auth/signup']) {
  test(`${path}: someone already logged in goes to their own page`, async ({ page, context }) => {
    await signIn(context);
    await person(page, { id: 'u1', role: 'student', status: 'incomplete', full_name: 'Ali Raza' });
    await page.goto(path);
    await expect(page).toHaveURL(/\/onboarding\/profile$/);
  });
}

test('a login the server no longer knows shows the form, not a circle', async ({ page, context }) => {
  await signIn(context);
  await page.route('**/auth/v1/user*', (route) => route.fulfill({ status: 403, json: { code: 403, error_code: 'user_not_found', msg: 'User not found' }, headers: cors }));
  await page.goto('/auth/login');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('the sun rises and the coaster drives on as the form fills, on every size of screen', async ({ page }) => {
  const errors = trackErrors(page);
  const at = () => page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    return { sun: box('.sr-sun').top, bus: box('.sr-drive > div').left, busRight: box('.sr-drive > div').right, sky: box('.sr-sky'), seal: box('.sr-sky img').bottom, busTop: box('.sr-drive > div').top, sealRight: box('.sr-sky img').right };
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height, name] of [[390, 844, 'phone'], [360, 640, 'small'], [768, 1024, 'tablet'], [1440, 900, 'wide']] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/auth/signup');
    await expect(page.locator('.sr-drive')).toBeVisible();
    const start = await at();
    expect(start.sun, name).toBeGreaterThan(0);
    // The seal never covers the coaster.
    expect(start.seal <= start.busTop + 14 || start.sealRight <= start.bus, name).toBe(true);
    await page.getByLabel('Full name').fill('Ali Raza');
    await page.getByLabel('Email').fill('ali@gmail.com');
    await page.getByLabel('Create password').fill('blue-van-7');
    await expect.poll(async () => (await at()).bus).toBeGreaterThan(start.bus + 100);
    const end = await at();
    expect(end.sun, name).toBeLessThan(start.sun);
    expect(end.busRight, name).toBeLessThanOrEqual(end.sky.right);
    expect(await horizontalOverflow(page), name).toBeLessThanOrEqual(0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/login-signup-${name}.png` });
  }
  expect(errors).toEqual([]);
});

test.describe('inside Instagram', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 402.0.0.0 Android' });
  test('the page says why Google can’t work there, and email still does', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/auth/signup');
    await expect(page.getByText(/Google sign-in doesn’t work inside this app/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Google/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Open in my browser' })).toHaveAttribute('href', /^intent:\/\/.+\/auth\/signup#Intent;scheme=http;end$/);
    await expect(create(page)).toBeEnabled();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/login-instagram.png` });
    expect(errors).toEqual([]);
  });
});
