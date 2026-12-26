import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { STAND_IN, server } from './playwright.signed-in.config';

/**
 * The goal's whole loop in a real browser (tests/signed-in/goal.loop.ts): set a goal, see an idea with its evidence
 * and its risk, try it with pretend money in two taps, see its result in Track Record. It runs on the build the
 * signed-in pictures use, on one fixed day with made-up prices (fixed-day.cjs), against the stand-in for Supabase
 * with its own rows (loop-rows.json). The app and the stand-in both run on that day. No real account, secret, database or price source is involved.
 * The build points at one stand-in address, so the pictures' stand-in must be stopped first.
 * nightly-result.loop.ts also runs the nightly job itself, so python3 needs the worker's packages (requirements.txt).
 */
const PORT = 3045;
/** The same build again, on the evening the nightly job has worked out a result: Wed 6 Jan 2027, 6pm in New York. */
export const LATER = { at: '2027-01-06T23:00:00Z', url: 'http://localhost:3047' };
/** Puts the fixed day in place in a server before it starts. */
const FIXED_DAY = { LYRA_FIXED_DAY: '1', NODE_OPTIONS: `--require ${join(__dirname, 'tests/signed-in/fixed-day.cjs')}` };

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
    // A press that cannot land says why in 20 seconds, and not after the test's whole two minutes.
    actionTimeout: 20_000,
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
      env: { ...FIXED_DAY, ROWS_FILE: 'loop-rows.json', REQUEST_LOG: 'signed-in-pictures/loop-requests.txt' },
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
        ...FIXED_DAY,
        ...server('fixed-day.cjs'),
      },
    },
    {
      command: 'npx next start -p 3047',
      url: `${LATER.url}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: STAND_IN,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sample-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'sample-service-key',
        ...FIXED_DAY,
        ...server('fixed-day.cjs'),
        LYRA_FIXED_DAY: LATER.at,
      },
    },
  ],
});
