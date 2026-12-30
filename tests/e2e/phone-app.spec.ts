import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, trackErrors } from './helpers';
import { cors, student } from './student-tables';

// The phone app (mobile/): the website's student pages, packed to run without the website.
const APP = 'http://127.0.0.1:3100/';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
/** Answers a login. `lasts` is how many seconds it is good for. */
async function accounts(page: Page, lasts = 3600) {
  const asked: { path: string; body: Record<string, unknown>; redirect: string | null }[] = [];
  await page.route('**/auth/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ headers: cors });
    const path = url.pathname.split('/auth/v1/')[1];
    asked.push({ path, body: request.postDataJSON() ?? {}, redirect: url.searchParams.get('redirect_to') });
    const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'ayesha@example.test', user_metadata: {}, app_metadata: {}, identities: [{ id: 'x' }] };
    if (path === 'signup') return route.fulfill({ json: user, headers: cors });
    if (path !== 'token') return route.fulfill({ status: 204, headers: cors });
    const now = Math.floor(new Date('2026-12-09T06:00:00Z').getTime() / 1000);
    const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: now + lasts, iat: now, role: 'authenticated', aud: 'authenticated' })}.c2ln`;
    return route.fulfill({ json: { access_token, refresh_token: 'r', token_type: 'bearer', expires_in: lasts, expires_at: now + lasts, user }, headers: cors });
  });
  // Not someone from the office, and not a driver.
  await page.route(/\/rest\/v1\/(admin_users|drivers)\b/, (route) => route.fulfill({ json: [], headers: cors }));
  return asked;
}
async function logIn(page: Page) {
  await page.getByLabel('Email').fill('ayesha@example.test');
  await page.getByLabel('Password', { exact: true }).fill('not-a-real-one');
  await page.getByRole('button', { name: 'Log in' }).click();
}
const next = (page: Page) => page.getByRole('region', { name: 'Next ride' });
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/app-${name}.png`, animations: 'disabled' });
};

test.beforeEach(({ page }) => page.setViewportSize({ width: 390, height: 844 }));

test('log in, close the app, open it again, send a fee, log out', async ({ page }) => {
  const errors = trackErrors(page);
  await accounts(page);
  const { calls } = await student(page);
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  // The office and drivers use the website.
  await expect(page.getByText('Admin login')).toHaveCount(0);
  await shot(page, 'login');
  await logIn(page);
  await expect(next(page)).toContainText('8:30 AM');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'rides');

  await page.goto(APP);
  await expect(next(page)).toContainText('8:30 AM');
  await page.getByRole('link', { name: 'Fees', exact: true }).click();
  await page.getByRole('button', { name: 'Gave cash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hammad' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send to the office' }).click();
  await expect(page.getByText('Waiting for the office').first()).toBeVisible();
  expect(calls.filter((call) => call.name === 'fee_receipts')).toHaveLength(1);
  await shot(page, 'fees');
  await page.goBack();
  await expect(next(page)).toBeVisible();

  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('no internet: the last saved rides show at once, and update when it is back', async ({ page }) => {
  const errors = trackErrors(page);
  await accounts(page, 120);
  const { calls } = await student(page, { vans: [{ ride_date: '2026-12-10', ride_time_id: 'a1', van: '101', van_type: 'Coaster', driver: 'Driver One', phone: null, road: null, late_minutes: 0 }] });
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toBeVisible();
  await expect(page.getByText(/Your rides as of/)).toHaveCount(0);

  // Hours later, with no signal: the login has to be renewed, and can't be.
  await page.clock.setSystemTime(new Date('2026-12-09T13:00:00Z'));
  const cut = (route: { abort: (why: string) => Promise<void> }) => route.abort('internetdisconnected');
  await page.route('http://127.0.0.1:54321/**', cut);
  await page.goto(APP);
  await expect(next(page)).toContainText('Qaiser Karyana');
  await expect(page.getByRole('region', { name: 'Van to the university' })).toContainText('101');
  await expect(page.getByRole('button', { name: /Account menu for Ayesha Khan/ })).toBeVisible();
  await page.clock.runFor(3_000);
  await expect(page.getByText('Connecting…')).toBeVisible();
  await expect(page.getByText('Your rides as of 11:00 AM today.')).toBeVisible();
  await page.getByRole('button', { name: 'Not coming' }).click();
  await expect(page.getByText('Still connecting. Try again in a moment.')).toBeVisible();
  // It tries for about half a minute before it says so.
  await expect(async () => {
    await page.clock.runFor(3_000);
    await expect(page.getByText('No connection', { exact: true })).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 20_000 });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'offline');
  await page.getByRole('region', { name: 'My week' }).getByRole('button', { name: /Fri/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('No connection. You can change rides when you have internet again.')).toBeVisible();
  expect(calls).toEqual([]);
  // Fees are not kept on the phone.
  await page.getByRole('link', { name: 'Fees', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Could not open this page' })).toBeVisible();
  await page.goBack();

  await page.unroute('http://127.0.0.1:54321/**', cut);
  await page.clock.setSystemTime(new Date('2026-12-09T06:00:30Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText(/Your rides as of/)).toHaveCount(0);
  await page.getByRole('region', { name: 'My week' }).getByRole('button', { name: /Fri/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(errors.filter((error) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(error))).toEqual([]);
});

test('no internet and nothing saved: it says to try again', async ({ page }) => {
  await accounts(page);
  await student(page);
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('CapacitorStorage.rides-2'));
  const cut = (route: { abort: (why: string) => Promise<void> }) => route.abort('internetdisconnected');
  await page.route('http://127.0.0.1:54321/**', cut);
  await page.goto(APP);
  await expect(async () => {
    await page.clock.runFor(3_000);
    await expect(page.getByRole('heading', { name: 'Could not open this page' })).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 20_000 });
  await page.unroute('http://127.0.0.1:54321/**', cut);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(next(page)).toBeVisible();
});

test('logging out without internet takes everything off the phone', async ({ page, context }) => {
  await accounts(page);
  await student(page);
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toBeVisible();
  const kept = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('CapacitorStorage')).length);
  await expect.poll(kept).toBe(2);
  await context.setOffline(true);
  await expect(page.getByText('No connection', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(await kept()).toBe(0);
  await context.setOffline(false);
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('a new student signs up, and the email leads to the website', async ({ page }) => {
  const errors = trackErrors(page);
  const asked = await accounts(page);
  await student(page);
  await page.goto(APP);
  await page.getByRole('link', { name: 'Reserve a seat' }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  // Both stores want the privacy policy in the app too. It opens on the website.
  await expect(page.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', 'https://portal.eagleselitepk.com/privacy');
  await shot(page, 'signup');
  await page.getByLabel('Full name').fill('Ayesha Khan');
  await page.getByLabel('Email').fill('ayesha@example.test');
  await page.getByLabel('Create password').fill('not-a-real-one');
  await page.getByRole('button', { name: /Create account/ }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(asked.find((call) => call.path === 'signup')?.redirect).toBe('https://portal.eagleselitepk.com/auth/confirm');
  expect(errors).toEqual([]);
});

test('someone still signing up goes on where they were', async ({ page }) => {
  const errors = trackErrors(page);
  await accounts(page);
  await student(page, { me: { status: 'incomplete', applied_at: null, route_id: null, pickup_point_id: null } });
  await page.goto(APP);
  await logIn(page);
  await expect(page).toHaveURL(/\/onboarding\/profile$/);
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible();
  await shot(page, 'form');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('a driver is sent to the website and logged out', async ({ page }) => {
  const loggedOut = page.waitForRequest('**/auth/v1/logout**');
  await accounts(page);
  await student(page);
  await page.route('**/rest/v1/drivers**', (route) => route.fulfill({ json: [{ id: 'u1' }], headers: cors }));
  await page.goto(APP);
  await logIn(page);
  await expect(page.getByRole('heading', { name: 'This app is for students' })).toBeVisible();
  // Only on this phone, not on the website.
  expect((await loggedOut).url()).toContain('scope=local');
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('the opening screen plays, hands its seal to the page, and never stays in the way', async ({ page }) => {
  const errors = trackErrors(page);
  await accounts(page);
  await student(page);
  const opening = page.locator('#opening');
  await page.goto(APP, { waitUntil: 'commit' });
  await expect(opening).toBeVisible();
  // It ends on the log-in page, not halfway to it, and the page gets its own seal back.
  await expect(opening).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.locator('#app img[src$="/emblem.png"]:visible')).toHaveCount(1);
  await logIn(page);
  await expect(next(page)).toContainText('8:30 AM');

  // A tap skips it.
  await page.goto(APP, { waitUntil: 'commit' });
  await page.locator('#opening.go').click({ position: { x: 20, y: 700 } });
  await expect(opening).toHaveCount(0, { timeout: 1_200 });
  await expect(next(page)).toContainText('8:30 AM');

  // Less movement, for people who asked their phone for that.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(APP, { waitUntil: 'commit' });
  await expect(opening).toHaveCount(0);
  await expect(next(page)).toContainText('8:30 AM');
  expect(errors).toEqual([]);
});

test('a slow connection turns the seal for a moment, then shows the outline of the page', async ({ page }) => {
  await accounts(page);
  await student(page);
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toBeVisible();
  // Nothing saved on the phone, and an office that doesn't answer yet.
  await page.evaluate(() => Object.keys(localStorage).filter((key) => /ride/i.test(key)).forEach((key) => localStorage.removeItem(key)));
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route(/\/rest\/v1\/profiles\b/, async (route) => { await held; await route.fallback(); });
  await page.goto(APP, { waitUntil: 'commit' });
  await expect(page.locator('#opening.wait')).toBeVisible();
  await expect(page.locator('#opening')).toHaveCount(0, { timeout: 8_000 });
  await expect(page.locator('.sd-outline')).toBeVisible();
  await shot(page, 'outline');
  answer();
  await expect(next(page)).toContainText('8:30 AM');
  await expect(page.locator('.sd-outline')).toHaveCount(0);
});

test('deleting the account leaves nothing on the phone', async ({ page }) => {
  const asked = await accounts(page);
  const { calls } = await student(page);
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toContainText('8:30 AM');
  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByText('Your account is deleted.')).toBeVisible();
  expect(calls.map((call) => call.name)).toContain('rpc/delete_my_account');
  expect(asked.at(-1)?.path).toBe('logout');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /auth-token|rides/i.test(key)))).toEqual([]);
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

/** Stands in for the phone's own side of alerts: `first` is what the phone says before anyone answers. */
async function phoneAlerts(page: Page, first: 'prompt' | 'granted' | 'denied' = 'prompt', answer: 'granted' | 'denied' = 'granted') {
  await page.addInitScript(({ first, answer }) => {
    const asked: string[] = [];
    const listeners: Record<string, (event: unknown) => void> = {};
    const allowed = () => ({ receive: localStorage.getItem('test-allowed') ?? first });
    const native: Record<string, () => unknown> = {
      checkPermissions: allowed,
      requestPermissions: () => { localStorage.setItem('test-allowed', answer); return allowed(); },
      register: () => { setTimeout(() => listeners.registration?.({ value: 'address-of-this-phone-0123456789' }), 0); },
    };
    const promise = ['checkPermissions', 'requestPermissions', 'register', 'unregister', 'createChannel'].map((name) => ({ name, rtype: 'promise' }));
    Object.assign(window, {
      phone: { asked, tap: (url: string) => listeners.pushNotificationActionPerformed?.({ actionId: 'tap', notification: { id: '1', data: { url } } }) },
      Capacitor: {
        PluginHeaders: [{ name: 'PushNotifications', methods: [...promise, { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'callback' }] }],
        nativePromise: async (_: string, method: string) => { asked.push(method); return native[method]?.(); },
        nativeCallback: (_: string, method: string, options: { eventName: string }, callback: (event: unknown) => void) => { if (method === 'addListener') listeners[options.eventName] = callback; return Promise.resolve('1'); },
      },
    });
  }, { first, answer });
  return {
    asked: () => page.evaluate(() => (window as unknown as { phone: { asked: string[] } }).phone.asked),
    tap: (url: string) => page.evaluate((to) => (window as unknown as { phone: { tap: (url: string) => void } }).phone.tap(to), url),
  };
}
const question = (page: Page) => page.getByRole('region', { name: 'Get alerts on this phone?' });

test('alerts: asked once, turned on, and a tap opens the right page', async ({ page }) => {
  const errors = trackErrors(page);
  const phone = await phoneAlerts(page);
  await accounts(page);
  const { calls } = await student(page);
  await page.goto(APP);
  await logIn(page);
  await expect(question(page)).toBeVisible();
  // Nothing goes to Google before the student says yes.
  expect(await phone.asked()).not.toContain('register');
  await shot(page, 'alerts');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await question(page).getByRole('button', { name: 'Turn on' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect.poll(() => calls.find((call) => call.name === 'rpc/save_app_phone')?.body).toEqual({ p_token: 'address-of-this-phone-0123456789' });
  await page.getByRole('button', { name: /Account menu/ }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await expect(page.getByText(/alerts/i)).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The app is open on Rides.
  await phone.tap('/dashboard#fees');
  await expect(page.getByRole('heading', { name: 'Fees', exact: true })).toBeAttached();
  await phone.tap('/dashboard');
  await expect(next(page)).toBeVisible();
  for (const wrong of ['https://example.test/', '//example.test/', '/admin/dashboard']) await phone.tap(wrong);
  await expect(next(page)).toBeVisible();
  expect(new URL(page.url()).host).toBe('127.0.0.1:3100');

  // Opened by the tap itself: the phone tells the app about it right after it starts.
  await page.goto(APP);
  await expect(next(page)).toBeVisible();
  await phone.tap('/dashboard#fees');
  await expect(page.getByRole('heading', { name: 'Fees', exact: true })).toBeAttached();
  expect(calls.filter((call) => call.name === 'rpc/save_app_phone').length).toBeGreaterThan(1);

  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect.poll(phone.asked).toContain('unregister');
  expect(errors).toEqual([]);
});

test('alerts: "Not now" is respected, and the menu still offers them', async ({ page }) => {
  await phoneAlerts(page, 'prompt', 'denied');
  await accounts(page);
  const { calls } = await student(page);
  await page.goto(APP);
  await logIn(page);
  await question(page).getByRole('button', { name: 'Not now' }).click();
  await expect(question(page)).toHaveCount(0);
  await page.goto(APP);
  await expect(next(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await page.getByRole('button', { name: /Account menu/ }).click();
  await shot(page, 'alerts-menu');
  await page.getByRole('button', { name: 'Turn on alerts' }).click();
  // They said no to the phone's own question.
  await page.getByRole('button', { name: /Account menu/ }).click();
  await expect(page.getByText('Alerts are off in your phone’s settings')).toBeVisible();
  expect(calls.map((call) => call.name)).not.toContain('rpc/save_app_phone');
});

test('alerts: offered while the office checks a new student', async ({ page }) => {
  await phoneAlerts(page);
  await accounts(page);
  await student(page, { me: { status: 'pending', applied_at: '2026-12-08T06:00:00Z' } });
  await page.goto(APP);
  await logIn(page);
  await expect(page.getByText('The office is checking your photos')).toBeVisible();
  await expect(question(page)).toBeVisible();
  await shot(page, 'alerts-waiting');
});

/** Stands in for the phone's browser. `launch` is the address that opened the app, if one did. */
async function phoneBrowser(page: Page, { ios = false, launch = '' } = {}) {
  await page.addInitScript(({ ios, launch }) => {
    const opened: string[] = [];
    const listeners: Record<string, (event: unknown) => void> = {};
    const native: Record<string, (options?: { url: string }) => unknown> = {
      getInfo: () => ({ id: 'com.eagleselitepk.app' }),
      getLaunchUrl: () => ({ url: launch }),
      open: (options) => void opened.push(options!.url),
    };
    const methods = (...names: string[]) => [...names.map((name) => ({ name, rtype: 'promise' })), { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'callback' }];
    Object.assign(window, {
      phone: { opened, tell: (name: string, event: unknown) => listeners[name]?.(event) },
      ...(ios && { CapacitorCustomPlatform: { name: 'ios', plugins: {} } }),
      Capacitor: {
        PluginHeaders: [{ name: 'App', methods: methods('getInfo', 'getLaunchUrl', 'exitApp') }, { name: 'Browser', methods: methods('open', 'close') }],
        nativePromise: async (_: string, method: string, options: { url: string }) => native[method]?.(options),
        nativeCallback: (_: string, method: string, options: { eventName: string }, callback: (event: unknown) => void) => { if (method === 'addListener') listeners[options.eventName] = callback; return Promise.resolve('1'); },
      },
    });
  }, { ios, launch });
  type Phone = { phone: { opened: string[]; tell: (name: string, event: unknown) => void } };
  return {
    opened: () => page.evaluate(() => (window as unknown as Phone).phone.opened),
    comeBack: (url: string) => page.evaluate((to) => (window as unknown as Phone).phone.tell('appUrlOpen', { url: to }), url),
    closeBrowser: () => page.evaluate(() => (window as unknown as Phone).phone.tell('browserFinished', null)),
  };
}
const google = (page: Page) => page.getByRole('button', { name: /Google/ });

test('Google: opens in the browser, comes back logged in, and can be cancelled', async ({ page }) => {
  const errors = trackErrors(page);
  const phone = await phoneBrowser(page);
  const asked = await accounts(page);
  await student(page);
  await page.goto(APP);
  await expect(page.getByRole('button', { name: /Apple/ })).toHaveCount(0);
  await shot(page, 'google');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  // A link in some other app can't log anyone in, or show an error.
  await phone.comeBack('com.eagleselitepk.app://login?code=not-asked-for');
  await phone.comeBack('com.eagleselitepk.app://login?error=server_error');
  await expect(google(page)).toHaveText('Continue with Google');
  await expect(page.getByText('Login didn’t finish')).toHaveCount(0);
  expect(asked).toEqual([]);

  // They close the browser.
  await google(page).click();
  await expect(google(page)).toHaveText('Connecting to Google…');
  await phone.closeBrowser();
  await expect(google(page)).toBeEnabled({ timeout: 4000 });
  // They say no on Google's page. Then Google breaks.
  await google(page).click();
  await phone.comeBack('com.eagleselitepk.app://login?error=access_denied');
  await expect(google(page)).toBeEnabled();
  await expect(page.getByText('Login didn’t finish')).toHaveCount(0);
  await google(page).click();
  await phone.comeBack('com.eagleselitepk.app://login?error=server_error');
  await expect(page.getByText('Login didn’t finish')).toBeVisible();

  await google(page).click();
  await expect.poll(async () => (await phone.opened()).length).toBe(4);
  const url = new URL((await phone.opened())[3]);
  expect(url.pathname).toBe('/auth/v1/authorize');
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ provider: 'google', redirect_to: 'com.eagleselitepk.app://login', prompt: 'select_account', code_challenge_method: 's256' });
  await phone.comeBack('com.eagleselitepk.app://login?code=one-time');
  await phone.comeBack('com.eagleselitepk.app://login?code=one-time');
  await phone.closeBrowser();
  await expect(next(page)).toContainText('8:30 AM');
  const logins = asked.filter((call) => call.path === 'token');
  expect(logins).toHaveLength(1);
  expect(logins[0].body).toMatchObject({ auth_code: 'one-time', code_verifier: expect.stringMatching(/.{40,}/) });
  await page.goto(APP);
  await expect(next(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('Google: still logs in when Android closed the app meanwhile, and only once', async ({ page }) => {
  await phoneBrowser(page, { launch: 'com.eagleselitepk.app://login?code=one-time' });
  const asked = await accounts(page);
  await student(page);
  // What the app had kept before it was closed.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('test-once')) return;
    sessionStorage.setItem('test-once', '1');
    localStorage.setItem('CapacitorStorage.sb-127-auth-token-code-verifier', JSON.stringify('kept-secret'));
  });
  await page.goto(APP);
  await expect(next(page)).toContainText('8:30 AM');
  expect(asked.filter((call) => call.path === 'token')).toHaveLength(1);
  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  // Android opens the app with the same old address again.
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(google(page)).toHaveText('Continue with Google');
  expect(asked.filter((call) => call.path === 'token')).toHaveLength(1);
});

test('iPhone: Google shows only together with Apple', async ({ page }) => {
  const phone = await phoneBrowser(page, { ios: true });
  await accounts(page);
  await student(page);
  let apple = false;
  await page.route('**/auth/v1/settings', (route) => route.fulfill({ json: { external: { google: true, apple } }, headers: cors }));
  const answered = page.waitForResponse('**/auth/v1/settings');
  await page.goto(APP);
  await answered;
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(google(page)).toHaveCount(0);
  apple = true;
  await page.goto(APP);
  await expect(google(page)).toBeVisible();
  await shot(page, 'apple');
  await page.getByRole('button', { name: 'Continue with Apple' }).click();
  await expect.poll(async () => (await phone.opened()).length).toBe(1);
  expect(new URL((await phone.opened())[0]).searchParams.get('provider')).toBe('apple');
  await phone.comeBack('com.eagleselitepk.app://login?code=one-time');
  await expect(next(page)).toBeVisible();
});

const PLAY = 'https://play.google.com/store/apps/details?id=com.eagleselitepk.app';
const updateScreen = (page: Page) => page.getByRole('heading', { name: 'Please update the app' });
/** A phone with build 3 of the app. `answers` is what the website says, one for each time it is asked; the last one stays. */
async function phoneWithBuild3(page: Page, platform: 'android' | 'ios', ...answers: { status?: number; body: string }[]) {
  await page.addInitScript((name) => {
    const listeners: Record<string, () => void> = {};
    const methods = [{ name: 'getInfo', rtype: 'promise' }, { name: 'getLaunchUrl', rtype: 'promise' }, { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'callback' }];
    Object.assign(window, {
      resume: () => listeners.resume?.(),
      CapacitorCustomPlatform: { name, plugins: {} },
      Capacitor: {
        PluginHeaders: [{ name: 'App', methods }],
        nativePromise: async (_: string, method: string) => (method === 'getInfo' ? { id: 'com.eagleselitepk.app', version: '1.2', build: '3' } : undefined),
        nativeCallback: (_: string, method: string, options: { eventName: string }, callback: () => void) => { if (method === 'addListener') listeners[options.eventName] = callback; return Promise.resolve('1'); },
      },
    });
  }, platform);
  const asked: string[] = [];
  await page.route('https://portal.eagleselitepk.com/**', (route) => {
    asked.push(route.request().url());
    const { status = 200, body } = answers.length > 1 ? answers.shift()! : answers[0];
    return body === 'cut' ? route.abort('internetdisconnected') : route.fulfill({ status, body, contentType: 'application/json', headers: cors });
  });
  return { asked, resume: () => page.evaluate(() => (window as unknown as { resume: () => void }).resume()) };
}
const oldest = (android: unknown, ios: unknown = 1, store = PLAY) => ({ body: JSON.stringify({ android: { oldest: android, store }, ios: { oldest: ios, store: '' } }) });

test('update: an app that is too old says so and leads to the store, logged in or not', async ({ page }) => {
  await accounts(page);
  await student(page);
  await phoneWithBuild3(page, 'android', oldest(3), oldest(4));
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toBeVisible();
  await page.goto(APP);
  await expect(updateScreen(page)).toBeVisible();
  await expect(next(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open the Play Store' })).toHaveAttribute('href', PLAY);
  await expect(page.locator('#opening')).toHaveCount(0);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'update');
});

test('update: an iPhone without a store link yet, and a link that is not a store', async ({ page }) => {
  await accounts(page);
  await phoneWithBuild3(page, 'ios', oldest(1, 4));
  await page.goto(APP);
  await expect(page.getByText('Open the App Store, search for Eagles Elite and tap Update.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Store/ })).toHaveCount(0);
});

for (const [what, answer] of Object.entries({
  'no internet': { body: 'cut' }, 'a missing file': { status: 404, body: 'Not found' }, 'a broken file': { body: '{' }, 'an empty file': { body: '{}' },
  'a number written as text': oldest('9'), 'the same version': oldest(3), 'an older one': oldest(1),
})) {
  test(`update: ${what} never stops anyone`, async ({ page }) => {
    await accounts(page);
    const { asked } = await phoneWithBuild3(page, 'android', answer);
    await page.goto(APP);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.locator('#opening')).toHaveCount(0);
    expect(asked).toHaveLength(1);
    await expect(updateScreen(page)).toHaveCount(0);
  });
}

test('update: an app left open asks again half a day later, not after a trip to the camera', async ({ page }) => {
  await accounts(page);
  const { asked, resume } = await phoneWithBuild3(page, 'android', oldest(3), oldest(4));
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect.poll(() => asked.length).toBe(1);
  await resume();
  await page.waitForTimeout(300);
  expect(asked).toHaveLength(1);
  await page.clock.setSystemTime(new Date('2026-12-09T19:00:00Z'));
  await resume();
  await expect(updateScreen(page)).toBeVisible();
});

test('update: the website lets the app read which versions work', async ({ request }) => {
  const answer = await request.get('/app-version.json');
  expect(answer.headers()['access-control-allow-origin']).toBe('*');
  expect(await answer.json()).toMatchObject({ android: { oldest: expect.any(Number) }, ios: { oldest: expect.any(Number) } });
});

test('it moves like an app: pages keep their place, and a panel can be pulled down', async ({ page }) => {
  const errors = trackErrors(page);
  await accounts(page);
  await student(page);
  await page.setViewportSize({ width: 390, height: 560 });
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00Z'));
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 200, behavior: 'instant' }));
  const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
  await page.getByRole('link', { name: 'Fees', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gave cash' })).toBeVisible();
  expect(await scrolled()).toBe(0);
  await page.getByRole('link', { name: 'Rides', exact: true }).click();
  await expect(next(page)).toBeVisible();
  expect(await scrolled()).toBe(200);

  await page.getByRole('region', { name: 'My week' }).getByRole('button', { name: /Fri/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  const pull = (far: number) => sheet.evaluate((panel, by) => {
    const touch = (type: string, y: number) => panel.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: panel, clientX: 190, clientY: y })] }));
    touch('touchstart', 100);
    touch('touchmove', 110);
    touch('touchmove', 110 + by);
    return new Promise<void>((done) => { setTimeout(() => { touch('touchend', 0); done(); }, 120); });
  }, far);
  // Not far enough: it goes back up.
  await Promise.all([pull(50), page.clock.runFor(200)]);
  await expect(sheet).toBeVisible();
  await Promise.all([pull(200), page.clock.runFor(200)]);
  await expect(sheet).toHaveCount(0);
  // Nothing of it stays behind.
  await expect(page.locator('.st-sheet')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a saved day shows at once, before the lists come back', async ({ page }) => {
  await accounts(page);
  const { calls } = await student(page);
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00Z'));
  await page.goto(APP);
  await logIn(page);
  await expect(next(page)).toContainText('8:30 AM');
  // From here the lists never answer. Saving still does.
  await page.route(/\/rest\/v1\/(ride_times|day_rides|weekly_rides)\b/, () => undefined);
  await page.getByRole('button', { name: 'Not coming', exact: true }).click();
  await expect(next(page)).toContainText('You’re not coming');
  await page.getByRole('button', { name: 'I’m coming' }).click();
  await expect(next(page)).toContainText('8:30 AM');
  expect(calls.map((call) => call.name)).toEqual(['rpc/save_ride', 'rpc/save_ride']);
});
