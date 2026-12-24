import { defineConfig, devices } from '@playwright/test';

/**
 * Browser smoke suite. It runs against the app in demo mode (no Supabase, no keys), which is the
 * same build Solo ships. CI builds first; see .github/workflows/e2e-smoke.yml.
 *
 * Lyra is used mostly on phones, so every spec runs at phone size. The page sweep also runs on desktop,
 * and two short files run in Safari's engine.
 */
const PORT = 3043;

export default defineConfig({
  testDir: './tests/e2e',
  // Not *.spec.ts / *.test.ts: Vitest would pick those up and try to run them.
  testMatch: '**/*.e2e.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  // One a processor on GitHub's runner, which has four. Two on a laptop.
  workers: process.env.CI ? 4 : 2,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The readers are in Sydney and the server renders in UTC, so hydration mismatches show up here.
    timezoneId: 'Australia/Sydney',
    locale: 'en-AU',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] }, testIgnore: '**/safari.e2e.ts' },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testMatch: '**/pages.e2e.ts' },
    // Safari's engine, for the few checks where it differs from Chrome's: its own file, and how it keeps history.
    { name: 'safari', use: { ...devices['iPhone 15'] }, testMatch: ['**/safari.e2e.ts', '**/back-after-hash.e2e.ts', '**/back-while-loading.e2e.ts'] },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
