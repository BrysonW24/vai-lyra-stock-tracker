import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * TEMPORARY: who starts the second visit when a page is left early in Safari's engine? It prints what each page saw
 * and fails nothing. It comes out before this branch is read.
 */
const TRIES = 30;

async function watch(page: Page, guard: 'on' | 'spent' = 'on') {
  const seen: string[] = [];
  const began = Date.now();
  const say = (words: string) => seen.push(`+${Date.now() - began} ${words}`);
  page.on('console', (message) => {
    if (message.text().startsWith('PROBE') || message.type() === 'error') say(message.text().slice(0, 170));
  });
  page.on('request', (request) => { if (request.isNavigationRequest()) say(`VISIT ${new URL(request.url()).pathname}`); });
  page.on('requestfailed', (request) => say(`stopped ${request.resourceType()} ${new URL(request.url()).pathname.slice(-44)} (${request.failure()?.errorText})`));
  await page.addInitScript((spent) => {
    if (spent) sessionStorage.setItem('lyra:chunk-reload', '1');
    const tell = (words: string) => console.info(`PROBE ${location.pathname} ${document.readyState} ${words}`);
    for (const name of ['beforeunload', 'pagehide']) addEventListener(name, () => tell(name));
    addEventListener('error', (event) => {
      const from = event.target as HTMLScriptElement & HTMLLinkElement;
      if (from?.tagName) tell(`error on ${from.tagName} rel=${from.rel ?? ''} ${(from.src || from.href || '').slice(-40)} guard used ${sessionStorage.getItem('lyra:chunk-reload-count') ?? 0}`);
      else tell(`error ${event.message}`);
    }, true);
    addEventListener('unhandledrejection', (event) => tell(`rejection ${event.reason?.name} ${event.reason?.message}`));
  }, guard === 'spent');
  return { seen, say };
}

/** What the guard on main does, put back beside the new one. */
const oldGuard = (page: Page) => page.addInitScript(() => addEventListener('error', (event) => {
  const from = event.target as HTMLScriptElement;
  if (from?.tagName !== 'SCRIPT' || !from.src.includes('/_next/static/') || sessionStorage.getItem('old-guard')) return;
  sessionStorage.setItem('old-guard', '1');
  location.reload();
}, true));

for (const guard of ['on'] as const) {
  for (let turn = 1; turn <= TRIES; turn += 1) {
    test(`left early, guard ${guard}, ${turn}`, async ({ page }) => {
      const { seen, say } = await watch(page, guard);
      await asReturningVisitor(page);
      await page.setViewportSize({ width: 1023, height: 800 });
      await page.goto('/watchlist');
      await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
      await page.context().addCookies([{ name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' }]);
      await page.setViewportSize({ width: 1279, height: 800 });
      say('leaving');
      const how = await page.goto('/watchlist').then(() => 'ok', (error: Error) => `INTERRUPTED ${error.message.split('\n')[0]!.slice(0, 130)}`);
      await page.waitForTimeout(500);
      const used = await page.evaluate(() => sessionStorage.getItem('lyra:chunk-reload-count')).catch(() => 'unread');
      console.log(`PROBE-RESULT again guard=${guard} ${how} used=${used}\n   ${seen.slice(-14).join('\n   ')}`);
    });
  }
}

/** The file Lyra-ci/cd saw cancelled in the failing runs: the Disclaimer page's, loaded ahead for its link, held back every time. */
for (const old of [true, false]) for (let turn = 1; turn <= 8; turn += 1) {
  test(`left while the Disclaimer file is held, old guard ${old}, ${turn}`, async ({ page }) => {
    const { seen, say } = await watch(page, 'on');
    if (old) await oldGuard(page);
    await asReturningVisitor(page);
    let asked = 0;
    await page.route('**/_next/static/chunks/app/disclaimer/page-*.js*', (route) => { if (route.request().method() === 'HEAD') return route.continue(); asked += 1; });
    await page.setViewportSize({ width: 1023, height: 800 });
    await page.goto('/watchlist');
    await page.waitForTimeout(1500);
    say('leaving');
    const how = await page.goto('/watchlist').then(() => 'ok', (error: Error) => `INTERRUPTED ${error.message.split('\n')[0]!.slice(0, 130)}`);
    await page.waitForTimeout(500);
    const used = await page.evaluate(() => sessionStorage.getItem('lyra:chunk-reload-count')).catch(() => 'unread');
    console.log(`PROBE-RESULT disclaimer old=${old} held=${asked} ${how} used=${used}\n   ${seen.slice(-14).join('\n   ')}`);
  });
}

/** The same as stopped-file.e2e.ts, with the old guard put back beside the new one: it should land on the wrong page. */
for (const old of [true, false]) {
  for (let turn = 1; turn <= 5; turn += 1) {
    test(`stopped file, old guard ${old}, ${turn}`, async ({ page }) => {
      const { seen } = await watch(page, 'on');
      if (old) await oldGuard(page);
      await asReturningVisitor(page);
      let asked = 0;
      await page.route((url) => url.searchParams.has('held'), (route) => { if (route.request().method() === 'HEAD') return route.continue(); asked += 1; });
      await page.route((url) => url.pathname === '/portfolio', async (route) => {
        if (route.request().isNavigationRequest()) await new Promise((done) => setTimeout(done, 700));
        await route.continue().catch(() => {});
      });
      await page.goto('/watchlist');
      await page.evaluate(() => {
        const own = document.querySelector<HTMLScriptElement>('script[src*="/_next/static/chunks/"]')!;
        const file = document.createElement('script');
        file.src = `${own.src.split('?')[0]}?held`;
        document.head.append(file);
      });
      await expect.poll(() => asked).toBe(1);
      const how = await page.goto('/portfolio').then(() => 'ok', (error: Error) => `INTERRUPTED ${error.message.split('\n')[0]!.slice(0, 130)}`);
      await page.waitForTimeout(1000);
      console.log(`PROBE-RESULT stopped old=${old} ${how} ended ${new URL(page.url()).pathname}\n   ${seen.slice(-14).join('\n   ')}`);
    });
  }
}

/** A reader who taps Portfolio while Watchlist is still fetching its files. */
for (const held of [1500]) {
  for (let turn = 1; turn <= 8; turn += 1) {
    test(`tapped early, files held ${held}, ${turn}`, async ({ page }) => {
      const { seen, say } = await watch(page, 'on');
      await asReturningVisitor(page);
      await page.setViewportSize({ width: 390, height: 800 });
      await page.route('**/_next/static/chunks/**/*.js*', async (route) => {
        await new Promise((done) => setTimeout(done, held));
        await route.continue().catch(() => {});
      });
      await page.goto('/watchlist', { waitUntil: 'commit' });
      const link = page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Portfolio' });
      await link.waitFor();
      say('tapping Portfolio');
      await link.click({ noWaitAfter: true }).catch((error: Error) => say(`tap: ${error.message.split('\n')[0]}`));
      await page.waitForTimeout(6_000);
      const used = await page.evaluate(() => sessionStorage.getItem('lyra:chunk-reload-count')).catch(() => 'unread');
      const at = new URL(page.url()).pathname;
      console.log(`PROBE-RESULT tap held=${held} ended ${at} ${at === '/portfolio' ? 'ok' : 'WRONG PAGE'} used=${used}\n   ${seen.slice(-14).join('\n   ')}`);
    });
  }
}
