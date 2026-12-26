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
    // Safari's engine, for the few checks where it differs from Chrome's: its own file, how it keeps history, the laptop bar, the pretend trade's pinned part, page files stopped by leaving, a theme's parts, a card's question in Ask, Home's first drawing on a laptop, Home holding still, names in a theme map, a waiting card's one height, a small chart's two days, the parts of a chart sheet, the row that names Home's small lines, the places that hold still while prices land, and the Australia tape and the bottom bar at 320. Also the AI pages on a phone.
    { name: 'safari', use: { ...devices['iPhone 15'] }, testMatch: ['**/safari.e2e.ts', '**/back-after-hash.e2e.ts', '**/back-while-loading.e2e.ts', '**/top-bar-from-1024.e2e.ts', '**/pretend-trade.e2e.ts', '**/stopped-file.e2e.ts', '**/theme-parts.e2e.ts', '**/ask-from-a-card.e2e.ts', '**/home-wide-first-paint.e2e.ts', '**/home-holds-still.e2e.ts', '**/theme-map.e2e.ts', '**/kept-room.e2e.ts', '**/line-days.e2e.ts', '**/chart-sheet.e2e.ts', '**/ones-to-watch-fit.e2e.ts', '**/economy-strip-320.e2e.ts', '**/bottom-bar-320.e2e.ts', '**/lesson-pictures.e2e.ts', '**/watchlist-names-first.e2e.ts', '**/watchlist-late-prices.e2e.ts', '**/places-hold-still.e2e.ts', '**/ticker-lead-chart.e2e.ts', '**/theme-back.e2e.ts', '**/policy-reports.e2e.ts', '**/columns.e2e.ts', '**/picks-proof.e2e.ts', '**/ai-routes.e2e.ts'] },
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
