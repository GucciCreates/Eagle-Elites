import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

type Row = Record<string, unknown>;

const APPLICANT: Row = {
  id: 'u1', full_name: 'Ayesha Khan', email: 'ayesha@example.test', role: 'student', status: 'incomplete',
  payment_reference: 'EE-7K3P9', amount_due: null, applied_at: null, requested_route_id: null, wants_ac: false,
};
const JOINING: Row = {
  ...APPLICANT, status: 'payment_pending', amount_due: 8000, requested_route_id: 'r2', routes: { name: 'Rawalpindi → H-11 / NUST' }, institution: 'NUST', pickup_area: 'Saddar',
  phone: '+923001234567', whatsapp_opt_in: true, gender: 'female', guardian_name: 'Khalid Khan', guardian_relation: 'Father', guardian_phone: '+923007654321',
};
const REJECTED: Row = { ...JOINING, status: 'rejected', applied_at: '2026-12-09T05:05:00Z', rejection_code: 'details_invalid', rejected_reason: 'Your guardian’s number does not work.', departure_group_id: 'g2', pickup_point_id: 'p2' };

/** The signed-in applicant's own row, kept up to date as the pages save to it. */
async function applicant(page: Page, row: Row, { photo = false } = {}) {
  const me = { ...row };
  const saved: Row[] = [];
  const uploads: string[] = [];
  const cnics: string[] = [];
  // The passport photo is added on the sign-up form, before the CNIC photos.
  const docs: Row[] = photo ? [{ id: 'photo', student_id: 'u1', kind: 'photo', path: 'u1/photo.jpg', status: 'pending', reason: null }] : [];
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  await page.route('**/rest/v1/profiles*', async (route) => {
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ headers: cors });
    if (method === 'PATCH') {
      const change = route.request().postDataJSON() as Row;
      saved.push(change);
      Object.assign(me, change);
      return route.fulfill({ status: 204, headers: cors });
    }
    const single = (route.request().headers().accept ?? '').includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? me : [me], headers: cors });
  });
  await page.route('**/storage/v1/object/**', (route) => {
    // Saves only: showing a saved photo asks for a signed link, which isn't one.
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'OPTIONS' && !path.includes('/object/sign/')) uploads.push(path);
    if (path.includes('/object/sign/')) return route.fulfill({ json: { signedURL: '/object/sign/preview.jpg?token=t' }, headers: cors });
    return route.fulfill({ json: { Key: 'ok', Id: 'ok' }, headers: cors });
  });
  // The two functions students send their CNIC through, as the database answers them.
  await page.route('**/rest/v1/rpc/save_cnic', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    const { p_cnic } = route.request().postDataJSON() as { p_cnic: string };
    if (p_cnic === '11111-1111111-1') return route.fulfill({ status: 409, json: { code: '23505', message: 'This CNIC already has an account. Log in to it, or message the office.' }, headers: cors });
    cnics.push(p_cnic);
    return route.fulfill({ json: p_cnic, headers: cors });
  });
  await page.route('**/rest/v1/rpc/submit_document', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    const { p_kind, p_path } = route.request().postDataJSON() as { p_kind: string; p_path: string };
    docs.splice(0, docs.length, ...docs.filter((doc) => doc.kind !== p_kind), { id: p_kind, student_id: 'u1', kind: p_kind, path: p_path, status: 'pending', reason: null });
    if (docs.filter((doc) => doc.kind !== 'uni_card' && doc.status !== 'rejected').length === 5) Object.assign(me, { status: 'pending', applied_at: '2026-12-09T06:00:00Z' });
    return route.fulfill({ json: me.status, headers: cors });
  });
  await page.route('**/rest/v1/student_documents*', (route) => route.fulfill({ json: docs, headers: cors }));
  return { me, saved, uploads, cnics, docs };
}

test.beforeEach(async ({ context }) => {
  await signIn(context);
});

test('step 2: campus picks the route, the summary adds up, and times are left to the dashboard', async ({ page }) => {
  const errors = trackErrors(page);
  const { saved, cnics } = await applicant(page, APPLICANT);
  await page.goto('/onboarding/profile');
  const summary = page.getByRole('region', { name: 'Your seat summary' });
  await expect(summary).toContainText('Choose your campus and route');

  // Nothing chosen yet: Continue explains what's missing and goes to the first gap.
  await page.getByRole('button', { name: /^Continue to student/ }).click();
  await expect(page.getByText('Choose your campus.')).toBeVisible();
  await expect(page.getByLabel('Campus', { exact: true })).toBeFocused();

  await page.getByLabel('Campus', { exact: true }).selectOption('NUST');
  await expect(page.getByLabel('Route', { exact: true })).toHaveValue('r2');
  await expect(page.getByText('Only 3 seats left')).toBeVisible();
  await page.getByLabel('Pickup area').selectOption({ label: 'Saddar' });
  await expect(page.getByText('Morning pickup')).toHaveCount(0);
  await expect(page.getByText(/choose your pickup and return times in your dashboard/)).toBeVisible();
  await expect(summary).toContainText('Saddar');
  await expect(summary).toContainText('Nothing to pay now');
  await expect(summary).not.toContainText('PKR');
  await expect(summary).toContainText('Draft saved');

  // Half-way through, the page is closed and opened again: everything is still there.
  await page.reload();
  await expect(summary).toContainText('Saddar');
  await expect(page.getByLabel('Pickup area')).toHaveValue('p2');

  await page.getByRole('button', { name: /^Continue to student/ }).click();
  await page.getByLabel('Your CNIC number').fill('1111111111111');
  await expect(page.getByLabel('Your CNIC number')).toHaveValue('11111-1111111-1');
  await page.getByLabel('Your mobile number').fill('0300 1234567');
  await page.getByLabel('Father’s name').fill('Khalid Khan');
  await page.getByLabel('Father’s mobile number').fill('0300 1234567');
  const open = page.getByRole('button', { name: 'Open my dashboard' });
  await open.click();
  await expect(page.getByText('Please read and accept the ride rules.')).toBeVisible();
  await expect(page.getByText('Choose Female or Male.')).toBeVisible();
  await expect(page.getByText(/This is your own number/)).toBeVisible();
  await page.getByRole('radio', { name: 'Female' }).click();
  await page.getByLabel('Father’s mobile number').fill('0300 7654321');
  await page.getByLabel(/I have read the ride rules/).check();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/join-form.png`, animations: 'disabled', fullPage: true });
  // One account per CNIC.
  await open.click();
  await expect(page.getByText(/This CNIC already has an account/)).toBeVisible();
  expect(saved).toHaveLength(0);
  await page.getByLabel('Your CNIC number').fill('6110112345671');
  await open.click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('region', { name: 'Your boarding pass' })).toBeVisible();

  expect(cnics).toEqual(['61101-1234567-1']);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    status: 'payment_pending', user_type: 'student', institution: 'NUST', departure_group_id: 'g2', requested_route_id: 'r2',
    wants_ac: false, gender: 'female', pickup_point_id: 'p2', pickup_area: 'Saddar', preferred_morning: null, preferred_evening: null,
    phone: '+923001234567', guardian_name: 'Khalid Khan', guardian_phone: '+923007654321', guardian_relation: 'Father',
  });
  // The draft is cleared once it's submitted.
  expect(await page.evaluate(() => localStorage.getItem('ee:onboarding:profile:u1'))).toBeNull();
  // Only the refused CNIC (409) is logged.
  expect(errors.filter((error) => !/409/.test(error))).toEqual([]);
});

test('step 2 starts with the route picked on the landing page', async ({ page }) => {
  await applicant(page, APPLICANT);
  await page.goto('/');
  const fares = page.locator('#fares');
  await fares.locator('label').filter({ hasText: 'H-11 / NUST' }).click();
  await fares.getByRole('switch', { name: /AC vehicle upgrade/ }).click();
  await fares.getByRole('link', { name: /Reserve seat on this route/ }).click();
  // Sign-up remembers it...
  await expect(page.locator('p', { hasText: 'Selected:' }).locator('visible=true')).toContainText('H-11 / NUST · PKR 8,500 a month with AC');
  // ...and so does step 2, which also works out the campus.
  await page.goto('/onboarding/profile');
  await expect(page.getByLabel('Campus', { exact: true })).toHaveValue('NUST');
  await expect(page.getByLabel('Route', { exact: true })).toHaveValue('r2');
  await expect(page.getByRole('region', { name: 'Your seat summary' })).toContainText('AC vehicle');
});

test('CNIC photos: each saves by itself, one can be sent back, and approval opens the dashboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = trackErrors(page);
  const { me, uploads, docs } = await applicant(page, JOINING, { photo: true });
  // The old payment link leads here too.
  await page.goto('/onboarding/payment');
  await expect(page).toHaveURL(/\/dashboard$/);
  const pass = page.getByRole('region', { name: 'Your boarding pass' });
  await expect(pass).toContainText('Locked');
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/join-home.png`, animations: 'disabled', fullPage: true });

  const photo = { name: 'card.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') };
  const own = page.getByRole('region', { name: 'Your CNIC' });
  await own.locator('input[type=file]').first().setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('no') });
  await expect(own.getByRole('alert')).toBeVisible();
  for (const label of ['Your CNIC, front', 'Your CNIC, back', 'Father’s CNIC, front', 'Father’s CNIC, back']) {
    await page.locator(`input[aria-label="${label}"]`).setInputFiles(photo);
    await expect(page.getByRole('button', { name: `${label}: Saved` })).toBeVisible();
  }
  expect(uploads).toHaveLength(4);
  expect(uploads[0]).toMatch(/\/student-documents\/u1\/cnic_front-\d+\.pdf$/);
  await expect(page.getByText('The office is checking your photos')).toBeVisible();
  await expect(pass).toContainText('5 of 5');
  await expect(pass).toContainText('Being checked');

  // Book stays locked, and Fees asks for nothing yet.
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await nav.getByRole('button', { name: 'Fees', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Fee status' })).toContainText('Nothing to pay now');
  await expect(page.getByRole('button', { name: 'Submit fee' })).toHaveCount(0);
  await nav.getByRole('button', { name: 'Home', exact: true }).click();

  // The office sends one back: only that one asks again.
  Object.assign(docs.find((doc) => doc.kind === 'guardian_back')!, { status: 'rejected', reason: 'The photo is blurry. Please take it again.' });
  me.status = 'payment_pending';
  await page.clock.fastForward(31_000);
  await expect(page.getByText('One photo needs another try')).toBeVisible();
  await expect(page.getByText('The photo is blurry. Please take it again.')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/join-retake.png`, animations: 'disabled', fullPage: true });
  await page.locator('input[aria-label="Father’s CNIC, back"]').setInputFiles(photo);
  await expect(page.getByText('The office is checking your photos')).toBeVisible();

  Object.assign(me, { status: 'active', route_id: 'r2', fee_start_date: '2026-12-10', fee_due_date: '2026-12-10', approved_at: '2026-12-09T06:01:00Z' });
  await page.clock.fastForward(31_000);
  await expect(pass).toContainText('Ready to ride');
  await expect(page.getByText(/You can ride from 10 December/)).toBeVisible();
  await expect(page.locator('section', { hasText: 'You’re in!' })).toHaveCSS('opacity', '1');
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/join-gold.png`, animations: 'disabled', fullPage: true });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Open my dashboard' }).click();
  await expect(pass).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a fee is submitted online or in cash, then waits for approval', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { uploads } = await applicant(page, { ...JOINING, status: 'active', route_id: 'r2', wants_ac: true, fee_status: 'unpaid', fee_start_date: '2026-12-08', fee_due_date: '2026-12-08', approved_at: '2026-12-07T06:00:00Z' });
  const receipts: Row[] = [{ id: 'old', student_id: 'u1', fee_month: '2026-12-01', amount_pkr: 100, method: 'online', paid_to: null, paid_on: '2026-12-08', transaction_id: 'TX-WRONG', status: 'rejected', review_note: 'The amount is wrong.', created_at: '2026-12-08T06:00:00Z' }];
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  let sent: Row | null = null;
  await page.route('**/rest/v1/fee_receipts*', (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: receipts, headers: cors });
    sent = route.request().postDataJSON() as Row;
    return route.fulfill({ status: 201, json: { id: 'new', status: 'pending', review_note: null, created_at: '2026-12-09T06:00:00Z', ...sent }, headers: cors });
  });
  await page.goto('/dashboard');
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Fees', exact: true }).click();
  const status = page.getByRole('region', { name: 'Fee status' });
  await expect(status).toContainText('PKR 8,500');
  await expect(status).toContainText('Unpaid');
  await expect(status).toContainText('Joined on7 December');
  await expect(status).toContainText('Pay by 11 December');
  await expect(status).toContainText('The amount is wrong.');
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/pay-unpaid.png`, animations: 'disabled', fullPage: true });
  await status.getByRole('button', { name: 'Submit again' }).click();

  const form = page.getByRole('region', { name: 'Submit fee' });
  await expect(form.getByRole('button', { name: /December 2026/ })).toHaveAttribute('aria-pressed', 'true');
  const send = form.getByRole('button', { name: 'Submit fee' });
  await send.click();
  await expect(form.getByText(/Enter the transaction ID/)).toBeVisible();
  await form.getByLabel('Transaction ID').fill('TX-100200');
  await send.click();
  await expect(form.getByText(/Attach the slip/)).toBeVisible();
  if (process.env.SHOT) await form.screenshot({ path: `${process.env.SHOT}/pay-online.png`, animations: 'disabled' });

  await form.getByRole('button', { name: 'Cash' }).click();
  await send.click();
  await expect(form.getByText('Write the name of the person you gave the cash to.')).toBeVisible();
  await form.getByLabel('Who did you give the cash to?').fill('Ahmed Raza');
  await form.getByLabel('Date you paid').fill('2026-12-08');
  if (process.env.SHOT) await form.screenshot({ path: `${process.env.SHOT}/pay-cash.png`, animations: 'disabled' });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await send.click();
  await expect(status).toContainText('Waiting for approval');
  await expect(status).toContainText('Cash to Ahmed Raza');
  await expect(status.getByRole('button')).toHaveCount(0);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/pay-waiting.png`, animations: 'disabled', fullPage: true });
  expect(sent).toEqual({ student_id: 'u1', fee_month: '2026-12-01', amount_pkr: 8500, method: 'cash', paid_to: 'Ahmed Raza', paid_on: '2026-12-08', transaction_id: null, proof_path: null });
  expect(uploads).toEqual([]);
});

test('a rejected application says why, and can be fixed and resubmitted', async ({ page }) => {
  const { saved } = await applicant(page, REJECTED);
  await page.goto('/onboarding/pending');
  await expect(page.getByText('Your guardian’s number does not work.')).toBeVisible();
  await page.getByRole('link', { name: 'Fix and resubmit' }).click();
  await expect(page.getByText('Your previous answers are filled in below.')).toBeVisible();
  await expect(page.getByLabel('Campus', { exact: true })).toHaveValue('NUST');
  await page.getByRole('button', { name: /^Continue to student/ }).click();
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
  await page.getByLabel('Your CNIC number').fill('6110112345671');
  await page.getByLabel('Father’s mobile number').fill('0300 7654322');
  await page.getByLabel(/I have read the ride rules/).check();
  await page.getByRole('button', { name: 'Open my dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(saved[0]).toMatchObject({ status: 'payment_pending', guardian_phone: '+923007654322', pickup_point_id: 'p2' });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const [path, row] of [['/onboarding/profile', APPLICANT], ['/onboarding/pending', REJECTED]] as const) {
    test(`${path} fits, and you can log out`, async ({ page }) => {
      await applicant(page, row);
      await page.goto(path);
      await page.getByRole('button', { name: 'Account menu for Ayesha Khan' }).click();
      await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
});
