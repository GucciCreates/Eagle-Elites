import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { serveDriverDay } from './driver-day';
import { signIn } from './helpers';

/** Every seal on screen has loaded and is round, not stretched. */
async function seals(page: Page, name: string, fullPage = false) {
  const marks = page.locator('img[src^="/brand/"]:visible');
  await expect(marks.first()).toBeVisible();
  const sizes = await marks.evaluateAll((all) => (all as HTMLImageElement[]).map((img) => ({ loaded: img.naturalWidth > 0, w: Math.round(img.getBoundingClientRect().width), h: Math.round(img.getBoundingClientRect().height), filter: getComputedStyle(img).filter })));
  for (const size of sizes) expect(size).toMatchObject({ loaded: true, h: size.w });
  if (process.env.SHOT) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage });
  }
  return sizes;
}

test.describe('the official seal', () => {
  test('public pages and the share image', async ({ page, request }) => {
    for (const [path, name] of [['/', 'landing'], ['/campus/nust', 'campus'], ['/staff', 'staff'], ['/auth/login', 'login'], ['/driver/login', 'driver-login'], ['/demo', 'student']]) {
      await page.setViewportSize({ width: 1280, height: 820 });
      await page.goto(path);
      await seals(page, `${name}-wide`);
      await page.setViewportSize({ width: 390, height: 800 });
      await seals(page, `${name}-phone`);
    }
    await page.getByRole('navigation', { name: 'Sections' }).last().getByRole('button', { name: 'Me', exact: true }).click();
    await page.getByRole('region', { name: 'My details' }).waitFor();
    await seals(page, 'student-id');
    await page.goto('/');
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await seals(page, 'footer');

    const manifest = await (await request.get('/manifest.webmanifest')).json();
    for (const path of ['/favicon.ico', '/icon.png', '/apple-icon.png', '/opengraph-image', '/icons/badge-96.png', ...manifest.icons.map((icon: { src: string }) => icon.src)]) {
      const answer = await request.get(path);
      expect([path, answer.status(), /^image\//.test(answer.headers()['content-type'] ?? '')]).toEqual([path, 200, true]);
    }
  });

  test('driver and office, dark and light', async ({ page, context }) => {
    await signIn(context);
    for (const theme of ['dark', 'light']) {
      await page.setViewportSize({ width: 1280, height: 820 });
      await page.goto('/admin/dashboard');
      await page.locator('.admin-shell').evaluate((shell, value) => shell.setAttribute('data-admin-theme', value), theme);
      await seals(page, `admin-${theme}-wide`);
      await page.setViewportSize({ width: 390, height: 800 });
      await seals(page, `admin-${theme}-phone`);
    }
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto('/admin/accounting');
    await seals(page, 'accounting');

    await serveDriverDay(page);
    await page.setViewportSize({ width: 378, height: 720 });
    await page.goto('/driver/dashboard');
    await page.getByRole('button', { name: 'Menu' }).click();
    for (const mode of ['dark', 'day']) {
      await page.locator('.drv').evaluate((app, value) => app.toggleAttribute('data-sun', value === 'day'), mode);
      const [header] = await seals(page, `driver-${mode}`);
      expect(header.filter).toBe('none');
    }
  });
});
