import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * Pictures of signed-in screens (tests/signed-in). Not the smoke suite and not a gate: it asserts nothing
 * about looks and fails only when a screen will not load. It runs against a build whose Supabase address
 * is the stand-in in tests/signed-in/stand-in.mjs, so no real account, secret or database is involved.
 * CI builds first and starts the stand-in; see .github/workflows/signed-in-pictures.yml.
 */
const PORT = 3044;
export const STAND_IN = 'http://127.0.0.1:24399';
/** A second copy of the same build that reaches nothing outside this machine, so a chart's made-up figures are its own on every run. */
export const CHARTS = 'http://localhost:3046';
/**
 * A third copy of the same build, for the pictures of Updates as one read alone: it is given a made-up shared store
 * (the stand-in's /store) holding one made-up published read, on one fixed day with made-up prices. No other picture
 * is taken from it, so every other screen is pictured with no shared store, as before.
 */
export const UPDATES = 'http://localhost:3048';
/** What every copy of the app loads before it starts: own-answers.cjs, so it shares no saved price with another copy, then its own files. */
export const server = (...files: string[]) => ({
  NODE_OPTIONS: ['own-answers.cjs', ...files].map((file) => `--require "${path.resolve('tests/signed-in', file)}"`).join(' '),
});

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
    // One press that cannot land fails in 20 seconds and not in the whole two minutes. The reasons are printed once the
    // run ends, and a few such presses used to outlast the job, so it was stopped with nothing said.
    actionTimeout: 20_000,
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'Australia/Sydney',
    locale: 'en-AU',
  },
  projects: [
    { name: 'chromium', testIgnore: ['**/charts.shots.ts', '**/every-page.shots.ts'] },
    // What two people on one browser see, a visitor's setup and look around, the phone faults, The world today, setting a goal, Home's two columns and Past your limit are checked in WebKit, Safari's engine, as well. So is Forgot your PIN.
    // Each engine has a job of its own that installs only that engine, so no file may choose its own browser.
    { name: 'webkit', testMatch: ['**/two-accounts.shots.ts', '**/visitor-setup.shots.ts', '**/look-around.shots.ts', '**/phone-faults.shots.ts', '**/world.shots.ts', '**/goal-setup.shots.ts', '**/goal-why.shots.ts', '**/goal-made-up.shots.ts', '**/home-holds-still.shots.ts', '**/home-columns.shots.ts', '**/past-limit.shots.ts', '**/forgot-pin.shots.ts', '**/updates-one-read.shots.ts', '**/goal-in-setup.shots.ts', '**/feedback.shots.ts'], use: { ...devices['Desktop Safari'] } },
    // The same pictures on an iPhone, at the phone widths. One pixel per pixel, so they sit beside Chromium's.
    { name: 'iphone', testMatch: ['**/pictures.shots.ts', '**/every-page.shots.ts'], grepInvert: / at 1280 |@second-half/, use: { ...devices['iPhone 15'], deviceScaleFactor: 1 } },
    // The charts, every width in both colours. A job of their own, so they take no time from the screens above.
    // Every page of the app rides with them, because this job has the time: all of it in Chromium, and half on an iPhone. The other half is in `iphone`.
    { name: 'charts', testMatch: ['**/charts.shots.ts', '**/every-page.shots.ts'] },
    { name: 'charts-iphone', testMatch: ['**/charts.shots.ts', '**/every-page.shots.ts'], grepInvert: / at 1280 |@first-half/, use: { ...devices['iPhone 15'], deviceScaleFactor: 1 } },
    { name: 'charts-safari', testMatch: '**/charts.shots.ts', grep: / at 1280 /, use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 } },
  ],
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
        ...server(),
        NEXT_PUBLIC_SUPABASE_URL: STAND_IN,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sample-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'sample-service-key',
      },
    },
    {
      command: 'npx next start -p 3046',
      url: `${CHARTS}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...server('nothing-outside.cjs'),
        NEXT_PUBLIC_SUPABASE_URL: STAND_IN,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sample-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'sample-service-key',
      },
    },
    {
      command: 'npx next start -p 3048',
      url: `${UPDATES}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        LYRA_UPDATES_DAY: '1',
        ...server('updates-day.cjs'),
        NEXT_PUBLIC_SUPABASE_URL: STAND_IN,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sample-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'sample-service-key',
        // Made up, like the address: the stand-in checks neither.
        UPSTASH_REDIS_REST_URL: `${STAND_IN}/store`,
        UPSTASH_REDIS_REST_TOKEN: 'sample-store-token',
      },
    },
  ],
});
