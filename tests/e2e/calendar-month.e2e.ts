import { asReturningVisitor, expect, test } from './support';

/**
 * The calendar's month, measured in a browser. From 1280px it sits beside the list without a tap
 * (explore-calendar.html: "The month grid stays at 1280, left of the list: same parts, two columns"), whole inside
 * its card, with today readable in light and in dark. On a phone it is one tap deeper, in the Show sheet, and
 * opening it never makes the page slide sideways.
 *
 * Measured on the gallery's copy of the view, with made-up events and a fixed today. `/calendar` itself cannot be
 * measured here: this run has no database, which is Solo, and Solo is told it has no calendar yet.
 */
const ADDRESS = '/visual-library/calendar';
for (const theme of ['light', 'dark'] as const) {
  test(`the calendar at 1280px, ${theme}: the month is beside the list, whole in its card, today readable`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    if (theme === 'dark') await page.addInitScript(() => localStorage.setItem('lyra-theme', 'dark'));
    await asReturningVisitor(page);
    await page.goto(ADDRESS);
    // Light is the served theme; a saved dark choice takes the attribute off before paint (lib/theme).
    expect(await page.locator('html').getAttribute('data-theme'), 'the theme under test is not the one drawn').toBe(theme === 'dark' ? null : 'light');

    const main = page.getByRole('main');
    const month = main.getByRole('table');
    await expect(month).toBeVisible();
    await expect(month.locator('td[aria-current="date"]')).toHaveCount(1);
    // The week starts on Monday, as the week strip's does.
    await expect(month.getByRole('columnheader').first()).toHaveAttribute('aria-label', 'Monday');
    const firstRow = main.locator('li:has(> button)').first();
    await expect(firstRow).toBeVisible();

    const seen = await month.evaluate((table) => {
      // Relative luminance contrast of two CSS colours (WCAG).
      const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      const paint = document.createElement('canvas').getContext('2d')!;
      const rgb = (colour: string) => {
        paint.clearRect(0, 0, 1, 1);
        paint.fillStyle = colour;
        paint.fillRect(0, 0, 1, 1);
        return [...paint.getImageData(0, 0, 1, 1).data];
      };
      const light = (colour: string) => {
        const [r, g, b] = rgb(colour);
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      };
      const ground = (el: Element): string => {
        for (let at: Element | null = el; at; at = at.parentElement) {
          const colour = getComputedStyle(at).backgroundColor;
          if (rgb(colour)[3] > 250) return colour;
        }
        return 'rgb(255, 255, 255)';
      };
      const contrast = (el: Element) => {
        const [ink, paper] = [light(getComputedStyle(el).color), light(ground(el))];
        return (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
      };
      const scroller = table.parentElement!;
      const today = table.querySelector('td[aria-current="date"]')!;
      // The day's number is the first words in its cell.
      const number = [...today.querySelectorAll('div')].find((el) => el.children.length === 0)!;
      const box = table.getBoundingClientRect();
      return {
        hidden: scroller.scrollWidth - scroller.clientWidth,
        right: box.right,
        top: box.top,
        today: contrast(number),
        cut: [...table.querySelectorAll('td button')].filter((button) => {
          const [inner, cell] = [button.getBoundingClientRect(), button.closest('td')!.getBoundingClientRect()];
          return inner.left < cell.left - 0.5 || inner.right > cell.right + 0.5;
        }).map((button) => button.textContent),
      };
    });
    expect(seen.hidden, 'the month scrolls sideways inside its card').toBeLessThanOrEqual(1);
    expect(seen.cut, 'an event runs out of its day').toEqual([]);
    expect(seen.today, "today's number is hard to read on its tint").toBeGreaterThanOrEqual(4.5);

    // Two columns: the list starts to the right of the month, level with it and not under it.
    const row = (await firstRow.boundingBox())!;
    expect(row.x, 'the list is not beside the month').toBeGreaterThanOrEqual(seen.right - 0.5);

    const wide = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(wide.scroll, `page is ${wide.scroll}px wide in a ${wide.client}px window`).toBeLessThanOrEqual(wide.client);
  });
}

test('the calendar at 375px: the month is one tap deeper, and opening it does not make the page slide', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await asReturningVisitor(page);
  await page.goto(ADDRESS);
  const main = page.getByRole('main');
  // The week strip leads on a phone; the month waits in the Show sheet.
  await expect(main.getByRole('group', { name: 'Weeks with upcoming events' })).toBeVisible();
  await expect(main.getByRole('table')).toHaveCount(0);

  await main.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('dialog', { name: 'Show' }).getByRole('button', { name: 'Month view' }).click();
  await expect(main.getByRole('table')).toBeVisible();

  const wide = await page.evaluate(() => ({ x: window.scrollX, scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(wide.x, 'the page slid sideways').toBe(0);
  expect(wide.scroll, `page is ${wide.scroll}px wide in a ${wide.client}px window`).toBeLessThanOrEqual(wide.client);

  for (const name of ['Previous month', 'Next month']) {
    const arrow = (await main.getByRole('button', { name }).boundingBox())!;
    expect(arrow.width, `${name} is too narrow to tap`).toBeGreaterThanOrEqual(44);
    expect(arrow.height, `${name} is too short to tap`).toBeGreaterThanOrEqual(44);
  }

  await main.getByRole('button', { name: 'Back to the week view' }).click();
  await expect(main.getByRole('group', { name: 'Weeks with upcoming events' })).toBeVisible();
});
