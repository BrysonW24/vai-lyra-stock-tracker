import { expect, test as base, type Page } from '@playwright/test';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Every test gets a `problems` list: console errors and uncaught exceptions from our own app.
 * Third-party requests (TradingView, logo favicons, Sentry) are stubbed so the suite does not
 * depend on anyone else being up.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      // Vercel's analytics scripts only exist when Vercel is serving the app, so they are stubbed too.
      await page.route(
        (url) => !LOCAL_HOSTS.has(url.hostname) || url.pathname.startsWith('/_vercel/'),
        (route) =>
          route.fulfill({
            status: 200,
            body: '',
            contentType: route.request().resourceType() === 'script' ? 'application/javascript' : 'text/plain',
          }),
      );
      page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        problems.push(`console: ${message.text()} ${message.location().url}`);
      });
      await use(problems);
    },
    { auto: true },
  ],
});

export { expect };

/** Skip the first-run gate: demo mode sends a new visitor to /welcome until this cookie exists. */
export async function asReturningVisitor(page: Page) {
  await page.context().addCookies([
    { name: 'lyra_onboarded', value: '1', domain: 'localhost', path: '/' },
  ]);
}

export async function expectNoCrash(page: Page) {
  await expect(page.getByText(/This page hit a problem|Lyra could not start/)).toHaveCount(0);
}

/** Ticker lookups go to Yahoo from the server; answer them here so journeys are repeatable. */
export async function stubTickerLookup(page: Page) {
  await page.route('**/api/ticker-lookup*', (route) => {
    const body = route.request().postDataJSON() as { symbol?: string } | null;
    const symbol = (body?.symbol ?? new URL(route.request().url()).searchParams.get('symbol') ?? '').toUpperCase();
    return route.fulfill({
      json: {
        valid: true,
        symbol,
        name: `${symbol} test company`,
        price: 100,
        currency: 'USD',
        exchange: 'NasdaqGS',
        changePercent: 1,
      },
    });
  });
}

export function readLocal<T>(page: Page, key: string): Promise<T | null> {
  return page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? 'null'), key) as Promise<T | null>;
}
