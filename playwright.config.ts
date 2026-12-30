import { defineConfig, devices } from '@playwright/test';
import { E2E_TODAY } from './tests/e2e/fixtures';

// End-to-end tests run the production build against tests/e2e/fake-supabase.mjs.
const SUPABASE_URL = 'http://127.0.0.1:54321';
const appEnv = {
  NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'e2e-placeholder',
  // Turns the Google map on; tests/e2e/maps.spec.ts answers for Google itself.
  NEXT_PUBLIC_GOOGLE_MAPS_KEY: 'e2e-placeholder',
};

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'off',
    ...devices['Desktop Chrome'],
    viewport: { width: 1366, height: 900 },
  },
  webServer: [
    {
      command: 'node tests/e2e/fake-supabase.mjs',
      env: { FAKE_TODAY: E2E_TODAY },
      url: `${SUPABASE_URL}/rest/v1/routes`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Build against the fake backend so the homepage is prerendered with sample fares.
      command: process.env.E2E_SKIP_BUILD ? 'npm run start' : 'npm run build && npm run start',
      url: 'http://127.0.0.1:3000/auth/login',
      env: appEnv,
      timeout: 300_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      // The phone app's own copy of the student pages (mobile/). Built aside, so mobile/www never holds a test build.
      command: 'npx vite build --outDir node_modules/.test-www && npx vite preview --outDir node_modules/.test-www --host 127.0.0.1 --port 3100 --strictPort',
      cwd: 'mobile',
      url: 'http://127.0.0.1:3100',
      env: { ...appEnv, ALERTS: 'on' },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
