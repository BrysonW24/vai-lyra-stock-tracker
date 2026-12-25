import { rmSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import signedIn from './playwright.signed-in.config';

/**
 * No dead ends: follows every link and presses every button (tests/walk), in Chromium and in Safari's engine. It uses the build, the
 * stand-in and the server of the signed-in pictures (playwright.signed-in.config.ts), so no real account, secret or
 * database is involved. See .github/workflows/no-dead-ends.yml.
 */
// What an earlier run followed must not count as followed in this one. Only the first process clears it, not the workers.
if (!process.env.TEST_WORKER_INDEX) rmSync('walk-report', { recursive: true, force: true });

export default defineConfig({
  ...signedIn,
  testDir: './tests/walk',
  testMatch: '**/*.walk.ts',
  timeout: 12 * 60_000,
  // A second try is made inside the walk, on the one control that needed it.
  retries: 0,
  workers: process.env.CI ? 4 : 2,
  use: { baseURL: signedIn.use!.baseURL, timezoneId: 'Australia/Sydney', locale: 'en-AU', serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
    // The same walk in WebKit, Safari's engine. It has no clipboard permission to grant, and asking for one is an error
    // there, so these two ask for none. The workflow looks for these names: keep them as written.
    { name: 'phone-safari', use: { ...devices['iPhone 15'], permissions: [] } },
    { name: 'laptop-safari', use: { ...devices['Desktop Safari'], permissions: [] } },
  ],
});
