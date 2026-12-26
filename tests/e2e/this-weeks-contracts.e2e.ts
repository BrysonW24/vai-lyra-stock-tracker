import { chromium, webkit } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * This week's contracts on the page Home's tile opens, with a made-up week. The days sit 34px apart on a 320 phone, so
 * no two logos or day names may touch, no word may leave the card, and each row is easy to press.
 */
const ADDRESS = '/visual-library/this-weeks-contracts';

for (const engine of [chromium, webkit]) {
  test(`the week line and every row fit, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 852 } });
    await asReturningVisitor(page);
    for (const state of ['two', 'many', 'none', 'not-read', 'older-not-read']) {
      await page.goto(`${ADDRESS}?state=${state}`);
      const card = page.locator('[data-week-card]');
      await expect(card).toBeVisible();
      for (const width of [320, 375, 430, 1280]) {
        await page.setViewportSize({ width, height: 852 });
        const wrong = await card.evaluate((whole) => {
          const found: string[] = [];
          const edge = whole.getBoundingClientRect();
          const line = whole.querySelector('[data-week-line]');
          const days = line ? [...line.children] : [];
          for (const part of [0, 1]) {
            const boxes = days.map((day) => (day.children.length > 1 ? day.children[part] : part ? day.children[0] : undefined)).filter((el): el is Element => Boolean(el)).map((el) => el.getBoundingClientRect());
            boxes.forEach((box, at) => {
              if (box.left < edge.left || box.right > edge.right) found.push(`day ${at} leaves the card`);
              if (at && box.left < boxes[at - 1]!.right - 0.5) found.push(`day ${at} touches the one before`);
            });
          }
          for (const row of whole.querySelectorAll('button')) {
            const box = row.getBoundingClientRect();
            if (box.height < 44) found.push(`"${row.textContent}" is ${box.height} high`);
            const mark = row.querySelector('[data-day-mark] [aria-hidden]')?.getBoundingClientRect();
            const title = row.querySelector('.line-clamp-2')?.getBoundingClientRect();
            if (mark && title && (mark.top < title.bottom || mark.right > box.right)) found.push(`the mark is not under "${row.textContent}"`);
          }
          return found;
        });
        expect(wrong, `${state} at ${width}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways, ${state} at ${width}`).toBeLessThanOrEqual(0);
      }
    }
    await browser.close();
  });
}
