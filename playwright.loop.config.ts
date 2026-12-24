import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { STAND_IN } from './playwright.signed-in.config';
// @ts-expect-error a plain Node file, loaded as it is before the app's server starts
import day from './tests/signed-in/fixed-day.cjs';

/**
 * The goal's whole loop in a real browser (tests/signed-in/goal.loop.ts): set a goal, see an idea with its evidence
 * and its risk, try it with pretend money in two taps, see its result in Track Record. It runs on the build the
 * signed-in pictures use, on one fixed day with made-up prices (fixed-day.cjs), against the stand-in for Supabase
 * started to keep what it is sent (keeps.mjs). No real account, secret, database or price source is involved.
 * The build points at one stand-in address, so the pictures' stand-in must be stopped first.
 */
const PORT = 3045;

export default defineConfig({
  testDir: './tests/signed-in',
  testMatch: '**/*.loop.ts',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  // One at a time: they share one stand-in, and each starts it again from the sample rows.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  outputDir: 'signed-in-pictures/loop',
  use: {
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'Australia/Sydney',
    locale: 'en-AU',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // The phone first, in Safari's engine: the iPhone app is Safari's engine too.
  projects: [
    { name: 'phone', use: { ...devices['iPhone 13'] } },
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: [
    {
      command: 'node tests/signed-in/stand-in.mjs',
      url: `${STAND_IN}/`,
      reuseExistingServer: false,
      env: { ROWS_FILE: 'loop-rows.json', KEEP_WRITES: '1', STARTS_AT: day.STARTS_AT, REQUEST_LOG: 'signed-in-pictures/loop-requests.txt' },
    },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: STAND_IN,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sample-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'sample-service-key',
        LYRA_FIXED_DAY: '1',
        NODE_OPTIONS: `--require ${join(__dirname, 'tests/signed-in/fixed-day.cjs')}`,
      },
    },
  ],
});
