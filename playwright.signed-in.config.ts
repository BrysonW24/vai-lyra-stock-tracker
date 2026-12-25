import { defineConfig, devices } from '@playwright/test';

/**
 * Pictures of signed-in screens (tests/signed-in). Not the smoke suite and not a gate: it asserts nothing
 * about looks and fails only when a screen will not load. It runs against a build whose Supabase address
 * is the stand-in in tests/signed-in/stand-in.mjs, so no real account, secret or database is involved.
 * CI builds first and starts the stand-in; see .github/workflows/signed-in-pictures.yml.
 */
const PORT = 3044;
export const STAND_IN = 'http://127.0.0.1:54399';

export default defineConfig({
  testDir: './tests/signed-in',
  testMatch: '**/*.shots.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'Australia/Sydney',
    locale: 'en-AU',
  },
  // The pictures are Chromium's. What two people on one browser see, and The world today, run in WebKit, Safari's engine, as well.
  projects: [{ name: 'chromium' }, { name: 'webkit', testMatch: ['**/two-accounts.shots.ts', '**/world.shots.ts'], use: { ...devices['Desktop Safari'] } }],
  webServer: [
    {
      command: 'node tests/signed-in/stand-in.mjs',
      url: `${STAND_IN}/`,
      reuseExistingServer: true,
      env: { REQUEST_LOG: 'signed-in-pictures/requests.txt' },
    },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: STAND_IN,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sample-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'sample-service-key',
      },
    },
  ],
});
