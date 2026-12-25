import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, expectNoCrash, test } from './support';

/**
 * "How Lyra's AI works" on a phone, measured in Chromium and in Safari's engine (founder, 25 Dec 2026: every
 * screen is made for the phone first). Nothing slides sideways, every press area is 44px or more, and the
 * bottom bar covers nothing. A visitor who is only looking around sees all of it.
 * Each size leaves pictures in import-shots, which CI keeps whether or not the run passes.
 */
const PAGES = [
  '/transparency', '/transparency/routes', '/transparency/routes/ask', '/transparency/routes/press',
  '/transparency/models', '/transparency/models/chat', '/transparency/tests', '/transparency/limits', '/transparency/limits/trade',
];

const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: `import-shots/${name}-light.png`, fullPage: true });
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  await page.screenshot({ path: `import-shots/${name}-dark.png`, fullPage: true });
};

for (const width of [320, 375, 430]) {
  test(`the AI pages fit a phone ${width} wide`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    for (const address of PAGES) {
      await page.goto(address);
      await expectNoCrash(page);
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      // The app scrolls smoothly, and Safari takes its time: measured on the way down, the bar covers whatever is passing.
      await page.waitForFunction(() => Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 1);
      const seen = await main.evaluate((element) => {
        const bar = [...document.querySelectorAll('nav')].find((nav) => {
          const box = nav.getBoundingClientRect();
          return getComputedStyle(nav).position === 'fixed' && box.height > 0 && box.top > innerHeight / 2;
        });
        const last = [...element.querySelectorAll('a')].filter((link) => link.offsetParent).at(-1)!;
        const small = [...element.querySelectorAll<HTMLElement>('a, button')].filter((one) => one.offsetParent).flatMap((one) => {
          // What a finger can hit is the control or the clear layer laid over it, whichever is larger: a row's
          // link is laid over its whole row, and on a touch screen the app gives every lone control 44px.
          const box = one.getBoundingClientRect();
          const layer = getComputedStyle(one, '::after');
          const over = layer.position === 'absolute';
          const width = Math.max(box.width, over ? parseFloat(layer.width) : 0);
          const height = Math.max(box.height, over ? parseFloat(layer.height) : 0);
          return width < 43.5 || height < 43.5 ? [`${one.textContent} ${Math.round(width)}x${Math.round(height)}`] : [];
        });
        return {
          sideways: document.documentElement.scrollWidth - innerWidth,
          past: [...element.querySelectorAll('*')].filter((one) => one.getBoundingClientRect().right > innerWidth + 1).length,
          small,
          covered: bar ? last.getBoundingClientRect().bottom > bar.getBoundingClientRect().top : false,
        };
      });
      expect(seen, `${address} at ${width}`).toEqual({ sideways: 0, past: 0, small: [], covered: false });
      if (address !== '/transparency') await shot(page, `ai-${info.project.name}-${width}-${address.split('/').at(-1)}`);
    }
  });
}

test('a row opens its route, and a step on a laptop says what happens there', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/transparency/routes');
  const main = page.getByRole('main');
  // On a phone the pictures only show the shape of the route: nothing small to press.
  await expect(main.getByRole('button', { name: /^Step 1,/ })).toHaveCount(0);
  await main.getByRole('link', { name: 'A question in Ask' }).click();
  await expect(main.getByRole('heading', { level: 1, name: 'A question in Ask' })).toBeVisible();
  await expect(main.getByText('Yes: answered with no model')).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/transparency/routes');
  await main.getByRole('button', { name: 'Step 4, plain code: Can code do this alone?' }).click();
  await expect(main.getByText('Yes: answered with no model')).toBeVisible();
  await expect(page).toHaveURL(/\/transparency\/routes$/);
  await shot(page, `ai-${info.project.name}-1280-routes`);
  await page.goto('/transparency/models');
  await expect(main.getByText('Asked first').first()).toBeVisible();
  await shot(page, `ai-${info.project.name}-1280-models`);
  await page.goto('/transparency/limits');
  await shot(page, `ai-${info.project.name}-1280-limits`);
  await page.goto('/transparency/routes');
  // The narrowest width that shows the laptop rows: thirteen pictures still fit beside the name and the count.
  await page.setViewportSize({ width: 1024, height: 900 });
  expect(await main.evaluate((element) => [...element.querySelectorAll('*')].filter((one) => one.getBoundingClientRect().right > innerWidth + 1).length)).toBe(0);
  await page.goto('/transparency/models');
  expect(await main.evaluate((element) => [...element.querySelectorAll('*')].filter((one) => one.getBoundingClientRect().right > innerWidth + 1).length)).toBe(0);
});
