import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { horizontalOverflow, signIn, trackErrors } from './helpers';

type Row = Record<string, unknown>;

const APPLICANT: Row = {
  id: 'u1', full_name: 'Ayesha Khan', email: 'ayesha@example.test', role: 'student', status: 'incomplete',
  payment_reference: 'EE-7K3P9', amount_due: null, applied_at: null, requested_route_id: null, wants_ac: false,
};
const PAYING: Row = { ...APPLICANT, status: 'payment_pending', amount_due: 9000, requested_route_id: 'r2', routes: { name: 'Rawalpindi → H-11 / NUST' } };
const WAITING: Row = {
  ...PAYING, status: 'pending', applied_at: '2026-12-09T05:05:00Z', institution: 'NUST', pickup_area: 'Saddar',
  cnic_last4: '01-235678-001', phone: '+923001234567', whatsapp_opt_in: true, payment_transaction_id: 'TX-100200',
};

/** The signed-in applicant's own row, kept up to date as the pages save to it. */
async function applicant(page: Page, row: Row) {
  const me = { ...row };
  const saved: Row[] = [];
  const uploads: string[] = [];
  let reads = 0;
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
    reads += 1;
    const single = (route.request().headers().accept ?? '').includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? me : [me], headers: cors });
  });
  await page.route('**/storage/v1/object/**', (route) => {
    if (route.request().method() !== 'OPTIONS') uploads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { Key: 'ok', Id: 'ok' }, headers: cors });
  });
  return { me, saved, uploads, reads: () => reads };
}

test.beforeEach(async ({ context }) => {
  await signIn(context);
});

test('step 2: campus picks the route, times follow the campus, and the summary adds up', async ({ page }) => {
  const errors = trackErrors(page);
  const { saved } = await applicant(page, APPLICANT);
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
  await page.getByRole('switch', { name: /AC vehicle/ }).click();
  // 6:30 AM is a NUST-only time.
  await page.getByRole('group', { name: 'Morning pickup' }).getByRole('button', { name: '6:30 AM' }).click();
  await page.getByRole('group', { name: 'Campus return' }).getByRole('button', { name: '4:30 PM' }).click();
  await expect(summary).toContainText('6:30 AM pickup · 4:30 PM return');
  await expect(summary).toContainText('Saddar');
  await expect(summary).toContainText('PKR 9,500'); // 8,000 + 500 AC + 1,000 reservation
  await expect(summary).toContainText('Draft saved');

  // Half-way through, the page is closed and opened again: everything is still there.
  await page.reload();
  await expect(summary).toContainText('PKR 9,500');
  await expect(page.getByLabel('Pickup area')).toHaveValue('p2');

  await page.getByRole('button', { name: /^Continue to student/ }).click();
  await page.getByLabel('Enrolment number').fill('01-235678-001');
  await page.getByLabel('Mobile number', { exact: true }).fill('0300 1234567');
  await page.getByLabel('Name', { exact: true }).fill('Khalid Khan');
  await page.getByLabel('Their mobile number').fill('0300 7654321');
  await page.getByLabel('Relation').selectOption('Father');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByText('Please read and accept the ride rules.')).toBeVisible();
  await page.getByLabel(/I have read the ride rules/).check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(/\/onboarding\/payment$/);

  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    status: 'payment_pending', user_type: 'student', institution: 'NUST', departure_group_id: 'g2', requested_route_id: 'r2',
    wants_ac: true, pickup_point_id: 'p2', pickup_area: 'Saddar', preferred_morning: '06:30', preferred_evening: '16:30',
    cnic_last4: '01-235678-001', phone: '+923001234567', guardian_name: 'Khalid Khan', guardian_phone: '+923007654321', guardian_relation: 'Father',
  });
  // The draft is cleared once it's submitted.
  expect(await page.evaluate(() => localStorage.getItem('ee:onboarding:profile:u1'))).toBeNull();
  expect(errors).toEqual([]);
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
  await expect(page.getByRole('switch', { name: /AC vehicle/ })).toBeChecked();
});

test('step 3: the receipt is dropped, shrunk, uploaded and submitted', async ({ page }) => {
  const errors = trackErrors(page);
  const { saved, uploads, me } = await applicant(page, PAYING);
  await page.goto('/onboarding/payment');
  await expect(page.getByRole('region', { name: 'First payment due' })).toContainText('PKR 9,000');
  await expect(page.getByRole('button', { name: 'Copy reference code' })).toBeVisible();
  await expect(page.getByText('PK31 MEZN 0098 3701 1450 7755')).toBeVisible();
  await page.getByRole('tab', { name: /Easypaisa/ }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Open Easypaisa');

  const submit = page.getByRole('button', { name: 'Submit payment proof' });
  await submit.click();
  await expect(page.getByText(/Enter the transaction ID from your bank receipt/)).toBeVisible();
  await page.getByLabel('Transaction ID').fill('TX-100200');
  await submit.click();
  await expect(page.getByText(/Please add a screenshot or PDF/)).toBeVisible();

  // The wrong kind of file is refused; a big photo is made smaller.
  await page.getByLabel('Payment receipt').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('no') });
  await expect(page.getByText(/Choose a photo \(JPG, PNG, WebP\) or a PDF/)).toBeVisible();
  const big = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 700;
    const ctx = canvas.getContext('2d')!;
    const pixels = ctx.createImageData(900, 700);
    for (let i = 0; i < pixels.data.length; i += 1) pixels.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const original = Buffer.from(big, 'base64');
  expect(original.length).toBeGreaterThan(400 * 1024);
  const drop = await page.evaluateHandle((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'receipt.png', { type: 'image/png' }));
    return transfer;
  }, big);
  await page.getByText('Drop your file here, or choose it.').dispatchEvent('drop', { dataTransfer: drop });
  await expect(page.getByText('receipt.jpg')).toBeVisible();
  await expect(page.getByText('Ready')).toBeVisible();
  await page.getByRole('button', { name: 'Remove file' }).click();
  await page.getByLabel('Payment receipt').setInputFiles({ name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(page.getByText('receipt.pdf')).toBeVisible();

  me.applied_at = '2026-12-09T06:00:00Z';
  await submit.click();
  await expect(page).toHaveURL(/\/onboarding\/pending$/);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toMatch(/\/payment-proofs\/u1\/payment-proof-\d+\.pdf$/);
  expect(saved).toEqual([{ payment_transaction_id: 'TX-100200', payment_proof_url: expect.stringMatching(/^u1\/payment-proof-\d+\.pdf$/), status: 'pending' }]);
  expect(errors).toEqual([]);
});

test('step 4: shows what was sent, checks every 30 seconds and opens the dashboard once approved', async ({ page }) => {
  const { me, reads } = await applicant(page, WAITING);
  await page.goto('/onboarding/pending');
  await expect(page.getByRole('heading', { name: 'We’re verifying your payment' })).toBeVisible();
  await expect(page.getByText('PKR 9,000 · Ref EE-7K3P9 · Dec 9, 10:05 AM PKT')).toBeVisible();
  await expect(page.getByText('Pending approval')).toBeVisible();

  await page.getByRole('button', { name: 'Check my details' }).click();
  await expect(page.locator('#sent-details')).toContainText('TX-100200');
  await expect(page.locator('#sent-details').getByRole('link')).toHaveAttribute('href', /wa\.me\/.*EE-7K3P9/);

  const before = reads();
  await page.clock.fastForward(30_000);
  await expect.poll(reads).toBeGreaterThan(before);

  me.status = 'active';
  await page.clock.fastForward(30_000);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('a rejected application says why, and can be fixed and resubmitted', async ({ page }) => {
  const { saved } = await applicant(page, { ...WAITING, status: 'rejected', rejection_code: 'details_invalid', rejected_reason: 'Your enrolment number has a digit missing.', departure_group_id: 'g2', pickup_point_id: 'p2' });
  await page.goto('/onboarding/pending');
  await expect(page.getByText('Your enrolment number has a digit missing.')).toBeVisible();
  await expect(page.getByText(/What to do: Check your enrolment number/)).toBeVisible();
  await page.getByRole('link', { name: 'Fix and resubmit' }).click();
  await expect(page.getByText('Your previous answers are filled in below.')).toBeVisible();
  await expect(page.getByLabel('Campus', { exact: true })).toHaveValue('NUST');
  await page.getByRole('button', { name: /^Continue to student/ }).click();
  await page.getByLabel('Enrolment number').fill('01-235678-0012');
  await page.getByLabel(/I have read the ride rules/).check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(/\/onboarding\/payment$/);
  expect(saved[0]).toMatchObject({ status: 'payment_pending', cnic_last4: '01-235678-0012', pickup_point_id: 'p2' });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const [path, row] of [['/onboarding/profile', APPLICANT], ['/onboarding/payment', PAYING], ['/onboarding/pending', WAITING]] as const) {
    test(`${path} fits, and you can log out`, async ({ page }) => {
      await applicant(page, row);
      await page.goto(path);
      await page.getByRole('button', { name: 'Account menu for Ayesha Khan' }).click();
      await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
});
