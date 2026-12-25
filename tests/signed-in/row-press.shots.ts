import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/support';
import { reader, signIn } from './session';

/** Throwaway: why the press on "Your pretend trades" times out on the iPhone project, and whether a finger opens the row. */
const READERS = { 'alerts-on': reader('alerts-reader@example.test'), 'briefs-only': reader('briefs-reader@example.test') };
const OPENED = /^(Against the index, same days|No pretend trades yet)$/;

async function open(page: Page) {
  await page.goto('/track-record');
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
  await page.addStyleTag({ content: '::-webkit-scrollbar { display: none; }' });
  const row = page.locator('summary').filter({ hasText: 'Your pretend trades' });
  await expect(row.first()).toBeVisible();
  await row.first().scrollIntoViewIfNeeded();
  return row;
}

for (const [who, user] of Object.entries(READERS)) {
  for (const width of [320, 375, 430]) {
    test(`row press, ${who} at ${width}: what is there, and whether a finger opens it`, async ({ page }) => {
      const say = (text: string) => console.log(`ROW ${who} ${width}: ${text}`);
      await page.setViewportSize({ width, height: 812 });
      await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
      let loads = 0;
      page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) loads += 1; });
      await signIn(page, user);

      const row = await open(page);
      const words = page.getByText('Your pretend trades', { exact: true });
      say(`rows ${await row.count()}, the words ${await words.count()}, page loads ${loads}`);
      const at: string[] = [];
      for (let i = 0; i < 5; i += 1) {
        at.push(JSON.stringify(await row.first().boundingBox()));
        await page.waitForTimeout(500);
      }
      say(`moved in 2.5 s: ${new Set(at).size > 1 ? at.join(' ') : `no, ${at[0]}`}`);
      say(await row.first().evaluate((summary) => {
        const name = (one: Element | null) => (one ? `<${one.tagName.toLowerCase()} class="${String(one.getAttribute('class')).slice(0, 60)}">` : 'nothing');
        const inner = [...summary.querySelectorAll('*')].find((one) => one.textContent?.trim() === 'Your pretend trades' && one.children.length === 0)!;
        const box = inner.getBoundingClientRect();
        const over = getComputedStyle(summary, '::after');
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return `at the middle of the words: ${name(hit)}, the row itself: ${hit === summary}; its ::after is ${over.content} ${over.position} ${over.width} x ${over.height}; a finger: ${matchMedia('(pointer: coarse)').matches}`;
      }));

      for (const [where, part] of [['the left', 0.08], ['the middle', 0.5], ['the arrow', 0.95]] as const) {
        const fresh = await open(page);
        const box = (await fresh.first().boundingBox())!;
        await page.touchscreen.tap(box.x + box.width * part, box.y + box.height / 2);
        const opened = await page.getByText(OPENED).first().waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
        say(`a finger on ${where}: ${opened ? 'opens' : 'DOES NOT OPEN'}`);
        expect.soft(opened, `a finger on ${where} opens the row`).toBe(true);
      }

      const fresh = await open(page);
      await fresh.first().click();
      await expect(page.getByText(OPENED).first()).toBeVisible();
      say(`a press on the row itself: opens; page loads ${loads}, five were asked for`);
    });
  }
}
