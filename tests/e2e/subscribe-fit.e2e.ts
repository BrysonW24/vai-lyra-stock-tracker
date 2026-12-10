import { expect, test } from './support';

/**
 * /subscribe on a phone, measured in the browser (row 582): every topic chip and the brand link
 * home are at least 44px tall, and the Themes and Desks labels are not cut. A label's words are
 * measured with a Range against its own box, because the coarse-pointer hit area (globals.css)
 * widens scrollWidth without anything being cut.
 */
for (const width of [320, 375]) {
  test(`/subscribe targets and labels fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/subscribe');
    const topics = page.getByRole('group', { name: 'Topics' });
    await expect(topics).toBeVisible();

    const chips = await topics.getByRole('button').evaluateAll((els) =>
      els.map((el) => ({ name: el.textContent?.trim() ?? '', height: el.getBoundingClientRect().height })),
    );
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(chip.height, `${chip.name} is ${chip.height}px tall`).toBeGreaterThanOrEqual(44);

    const home = await page.locator('header a[href="/welcome"]').evaluate((el) => el.getBoundingClientRect().height);
    expect(home, `the brand link is ${home}px tall`).toBeGreaterThanOrEqual(44);

    for (const word of ['Themes', 'Desks']) {
      const fit = await topics.getByText(word, { exact: true }).evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return { text: range.getBoundingClientRect().width, box: el.getBoundingClientRect().width };
      });
      expect(fit.text, `${word} needs ${fit.text}px in ${fit.box}px`).toBeLessThanOrEqual(fit.box + 0.5);
    }

    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll, `page is ${scroll}px wide in a ${client}px window`).toBeLessThanOrEqual(client);
  });
}
