import { expect, test as base } from '@playwright/test';

/**
 * Every end-to-end test runs at the same moment: Wednesday 9 December 2026,
 * 11:00 AM in Pakistan. The fake backend's sample data uses the same day
 * (FAKE_TODAY in playwright.config.ts), so results don't depend on the
 * weekday or the hour CI happens to run. Time still moves forward from
 * there, so timers and animations behave normally.
 */
export const E2E_NOW = '2026-12-09T06:00:00Z';
export const E2E_TODAY = '2026-12-09';

export const test = base.extend({
  page: async ({ page }, run) => {
    await page.clock.install({ time: new Date(E2E_NOW) });
    await run(page);
  },
});

export { expect };
