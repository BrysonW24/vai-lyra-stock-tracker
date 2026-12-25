import { chromium, webkit } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Portfolio's "How your holdings move together". Its first column is 57px and its days share what is left of a phone,
 * so names, dates and figures must stay whole and apart in every state, and the sheets must fit too.
 */
for (const engine of [chromium, webkit]) {
  test(`every state fits and no two labels touch, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 852 } });
    await asReturningVisitor(page);
    await page.goto('/visual-library/moves-together');
    const states = page.locator('[data-state]');
    await expect(states).toHaveCount(12);
    await expect(page.locator('[data-state="drawn"] [data-fell-grid]')).toBeVisible();
    for (const width of [320, 375, 430, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 852 });
      const wrong = await states.evaluateAll((all) => all.flatMap((state) => {
        const name = state.getAttribute('data-state');
        const boxes = (what: string, root: Element = state) => [...root.querySelectorAll(what)].map((node) => ({ node, box: node.getBoundingClientRect() })).filter(({ box }) => box.width > 0);
        const cut = boxes('[data-grid-name]').filter(({ node }) => node.scrollWidth > node.clientWidth).map(({ node }) => `${name}: ${node.textContent} is cut`);
        const touching = boxes('[data-fell-grid]').flatMap(({ node }) => {
          const days = boxes('[data-day-name]', node);
          return days.slice(1).filter(({ box }, at) => box.left < days[at]!.box.right + 4).map(({ node: day }) => `${name}: ${day.textContent} touches the day before it`);
        });
        const edge = state.getBoundingClientRect().right + 1;
        const outside = boxes('[data-together] *').filter(({ node, box }) => box.right > edge && !node.closest('.sr-only')).map(({ node }) => `${name}: ${node.textContent?.slice(0, 30)} runs off the side`);
        const small = boxes('button').filter(({ node, box }) => !node.hasAttribute('aria-hidden') && box.height < 43.5).map(({ node }) => `${name}: ${node.textContent} is ${box.height} tall`);
        // The laptop's bar has no height of its own: each part must be as tall as its row, in Safari's engine too.
        const bars = boxes('[data-money-bar="upright"]').flatMap(({ node: whole }) => {
          const rows = [...whole.children].map((row) => ({ row: row.getBoundingClientRect().height, bar: row.querySelector('[role="img"]')?.getBoundingClientRect().height ?? 0 }));
          return rows.length && rows.every(({ row, bar }) => bar >= 20 && Math.abs(bar - row) <= 1) ? [] : [`${name}: the upright bar is ${JSON.stringify(rows)}`];
        });
        return [...cut, ...touching, ...outside, ...small, ...bars];
      }));
      expect(wrong, `at ${width}`).toEqual([]);
      await expect(page.locator(`[data-state="drawn"] [data-money-bar="${width < 1280 ? 'across' : 'upright'}"]`)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways at ${width}`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 320, height: 852 });
    const drawn = page.locator('[data-state="drawn"]');
    for (const open of ['See each day', '2022', 'How it is counted']) {
      await drawn.getByRole('button', { name: open }).first().click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText(/Yahoo Finance, Wed 23 Dec close/)).toBeVisible();
      expect(await sheet.evaluate((node) => node.scrollWidth - node.clientWidth), `${open} fits`).toBeLessThanOrEqual(0);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
    }
    await browser.close();
  });
}
