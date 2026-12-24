import { defineConfig, devices } from '@playwright/test';

/** Never to be merged. Runs tests/proof against the signed-in build. */
export default defineConfig({
  testDir: './tests/proof',
  testMatch: '**/*.proof.ts',
  timeout: 180_000,
  fullyParallel: true,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3044', timezoneId: 'Australia/Sydney', locale: 'en-AU' },
  webServer: { command: 'npx next start -p 3044', url: 'http://localhost:3044/api/health', reuseExistingServer: false, timeout: 120_000 },
});
