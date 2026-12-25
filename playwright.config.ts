import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * Browser smoke suite. It runs against the app in demo mode (no Supabase, no keys), which is the
 * same build Solo ships. CI builds first; see .github/workflows/e2e-smoke.yml.
 *
 * Lyra is used mostly on phones, so every spec runs at phone size. The page sweep also runs on desktop,
 * and two short files run in Safari's engine.
 */
const PORT = 3043;
/** A second copy of the same build whose outside sources never answer (tests/e2e/slow-sources.e2e.ts). */
export const SILENT_PORT = 3045;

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
<<<<<<< HEAD
    // Safari's engine, for the few checks where it differs from Chrome's: its own file, how it keeps history, the laptop bar, the pretend trade's pinned part, page files stopped by leaving, a theme's parts, a card's question in Ask, and Home holding still.
    { name: 'safari', use: { ...devices['iPhone 15'] }, testMatch: ['**/safari.e2e.ts', '**/back-after-hash.e2e.ts', '**/back-while-loading.e2e.ts', '**/top-bar-from-1024.e2e.ts', '**/pretend-trade.e2e.ts', '**/stopped-file.e2e.ts', '**/theme-parts.e2e.ts', '**/ask-from-a-card.e2e.ts', '**/home-holds-still.e2e.ts'] },
=======
    // Safari's engine, for the few checks where it differs from Chrome's: its own file, how it keeps history, the laptop bar, the pretend trade's pinned part, page files stopped by leaving, a theme's parts, a card's question in Ask, and Home's first drawing on a laptop.
    { name: 'safari', use: { ...devices['iPhone 15'] }, testMatch: ['**/safari.e2e.ts', '**/back-after-hash.e2e.ts', '**/back-while-loading.e2e.ts', '**/top-bar-from-1024.e2e.ts', '**/pretend-trade.e2e.ts', '**/stopped-file.e2e.ts', '**/theme-parts.e2e.ts', '**/ask-from-a-card.e2e.ts', '**/home-wide-first-paint.e2e.ts'] },
>>>>>>> origin/main
  ],
  webServer: [
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx next start -p ${SILENT_PORT}`,
      url: `http://localhost:${SILENT_PORT}/api/health`,
      env: { NODE_OPTIONS: `--require "${path.resolve('tests/e2e/silent-sources.cjs')}"` },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
