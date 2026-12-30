import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Every seal on screen has loaded and is round, not stretched. (Its own size: the phone on the home page is tilted.) */
async function seals(page: Page, name: string, fullPage = false) {
  const marks = page.locator('img[src^="/brand/"]:visible');
  await expect(marks.first()).toBeVisible();
  const sizes = await marks.evaluateAll((all) => (all as HTMLImageElement[]).map((img) => ({ loaded: img.naturalWidth > 0, w: img.offsetWidth, h: img.offsetHeight, filter: getComputedStyle(img).filter })));
  for (const size of sizes) expect(size).toMatchObject({ loaded: true, h: size.w });
  if (process.env.SHOT) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage });
  }
  return sizes;
}

test.describe('the official seal', () => {
  test('public pages and the share image', async ({ page, request }) => {
    for (const [path, name] of [['/', 'landing'], ['/campus/nust', 'campus'], ['/staff', 'staff'], ['/auth/login', 'login'], ['/driver/login', 'driver-login']]) {
      await page.setViewportSize({ width: 1280, height: 820 });
      await page.goto(path);
      await seals(page, `${name}-wide`);
      await page.setViewportSize({ width: 390, height: 800 });
      await seals(page, `${name}-phone`);
    }
    await page.goto('/');
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await seals(page, 'footer');

    const manifest = await (await request.get('/manifest.webmanifest')).json();
    for (const path of ['/favicon.ico', '/icon.png', '/apple-icon.png', '/opengraph-image', '/icons/badge-96.png', ...manifest.icons.map((icon: { src: string }) => icon.src)]) {
      const answer = await request.get(path);
      expect([path, answer.status(), /^image\//.test(answer.headers()['content-type'] ?? '')]).toEqual([path, 200, true]);
    }
  });

});
