import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { signIn } from './helpers';
import { cors, student } from './student-tables';

// A weak signal can swallow a request without failing it: the answer never comes.
// Nothing may wait for ever, and trying again must work.
const JOINING = {
  id: 'u1', full_name: 'Ayesha Khan', email: 'ayesha@example.test', role: 'student', status: 'payment_pending', payment_reference: 'EE-7K3P9', requested_route_id: 'r2',
  institution: 'NUST', pickup_area: 'Saddar', guardian_relation: 'Father', applied_at: null,
};
const PHOTO = { name: 'cnic.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('a small picture') };

/** Sends the first `lost` requests nowhere, then lets them through. */
async function swallow(page: Page, url: string | RegExp, lost = 1) {
  let asked = 0;
  await page.route(url, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    if (++asked > lost) await route.fallback();
  });
  return () => asked;
}

test.beforeEach(({ page }) => page.setViewportSize({ width: 360, height: 640 }));

test('a photo that gets stuck says it is slow, then gives up, and the next try works', async ({ page, context }) => {
  await signIn(context);
  const docs: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: (route.request().headers().accept ?? '').includes('vnd.pgrst.object') ? JOINING : [JOINING], headers: cors }));
  await page.route('**/rest/v1/student_documents*', (route) => route.fulfill({ json: docs, headers: cors }));
  await page.route('**/rest/v1/rpc/submit_document', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    const { p_kind: kind, p_path: path } = route.request().postDataJSON() as { p_kind: string; p_path: string };
    docs.push({ id: kind, kind, path, status: 'pending', reason: null });
    return route.fulfill({ json: 'payment_pending', headers: cors });
  });
  await page.route('**/storage/v1/object/**', (route) => route.fulfill({ json: { Key: 'ok', Id: 'ok', signedURL: '/x' }, headers: cors }));
  const asked = await swallow(page, /\/storage\/v1\/object\/student-documents\//);
  await page.goto('/onboarding/photos');
  const tile = page.getByRole('button', { name: /^Your CNIC, front: / });
  const pick = () => page.getByLabel('Your CNIC, front', { exact: true }).setInputFiles(PHOTO);
  await pick();
  await expect(tile).toContainText('Saving…');
  await expect.poll(asked).toBe(1);
  await page.clock.fastForward(7_000);
  await expect(page.getByText('Slow internet. Still sending, keep this page open.')).toBeVisible();
  if (process.env.SHOT) { await tile.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}/weak-photo.png` }); }
  await page.clock.fastForward(180_000);
  await expect(page.getByText('The photo did not upload. Check your internet and try again.').first()).toBeVisible();
  await expect(page.getByText(/Slow internet/)).toHaveCount(0);
  await pick();
  await expect(tile).toContainText('Saved');
});

test('rides that never load say so, and come by themselves later', async ({ page, context }) => {
  await signIn(context);
  await student(page);
  const asked = await swallow(page, '**/rest/v1/ride_times*');
  await page.goto('/dashboard');
  await expect.poll(asked).toBe(1);
  await page.clock.fastForward(25_000);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/weak-rides.png` });
  await page.clock.fastForward(21_000);
  await expect(page.getByRole('region', { name: 'Next ride' })).toContainText('8:30 AM');
});

test('a ride that never saves says so, and saves on the next try', async ({ page, context }) => {
  await signIn(context);
  const { calls } = await student(page);
  const asked = await swallow(page, '**/rest/v1/rpc/save_ride');
  // 3 PM: tomorrow's ride is next.
  await page.clock.setSystemTime(new Date('2026-12-09T10:00:00Z'));
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Not coming' }).click();
  await expect.poll(asked).toBe(1);
  await page.clock.fastForward(25_000);
  await expect(page.getByText('No connection. Check your internet and try again.')).toBeVisible();
  expect(calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Not coming' }).click();
  await expect(page.getByRole('button', { name: 'I’m coming' })).toBeVisible();
  expect(calls.map((call) => call.name)).toEqual(['rpc/save_ride']);
});

test('a log-in that gets no answer can be tried again', async ({ page }) => {
  const asked = await swallow(page, '**/auth/v1/token*');
  await page.goto('/auth/login');
  await page.getByLabel('Email').fill('ayesha@example.test');
  await page.getByLabel('Password', { exact: true }).fill('not-a-real-one');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect.poll(asked).toBe(1);
  await page.clock.fastForward(25_000);
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeEnabled();
  await expect(page.locator('form, main').getByText(/connection|internet|offline/i).first()).toBeVisible();
});
