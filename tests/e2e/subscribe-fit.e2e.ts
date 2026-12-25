import { expect, test } from './support';

/**
 * /subscribe on a phone, measured in the browser (row 582). Since the page moved to the kit, the
 * sign-up is an opening and three short screens. The smoke build has no channel switched on, so a
 * visitor there sees only the opening, with its button waiting and saying why: that is what is
 * measured here. The brand link home and the waiting button are at least 44px tall, the reason is
 * the button's description, and nothing scrolls sideways. The form screens' chips, labels and
 * choices are held at 44px by subscribe-targets-582 and tap-targets-614, which can switch the
 * channels on.
 */
for (const width of [320, 375]) {
  test(`/subscribe targets and labels fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/subscribe');

    // Drawn before it is measured. The page arrives behind the loading screen with its own parts in the document
    // but hidden for a moment, and a hidden link measures 0px: that failed once on GitHub and passed on a second try.
    const brand = page.locator('header a[href="/welcome"]');
    await expect(brand).toBeVisible();
    const home = await brand.evaluate((el) => el.getBoundingClientRect().height);
    expect(home, `the brand link is ${home}px tall`).toBeGreaterThanOrEqual(44);

    const start = page.getByRole('button', { name: 'Get the briefing' });
    await expect(start).toBeVisible();
    const box = await start.evaluate((el) => el.getBoundingClientRect().height);
    expect(box, `Get the briefing is ${box}px tall`).toBeGreaterThanOrEqual(44);
    await expect(start).toHaveAttribute('aria-disabled', 'true');
    await expect(start).toHaveAccessibleDescription('Subscriptions are not switched on in this environment yet.');

    const why = await page.locator('#subscribe-off-why').evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return { text: range.getBoundingClientRect().width, box: el.getBoundingClientRect().width };
    });
    expect(why.text, `the reason needs ${why.text}px in ${why.box}px`).toBeLessThanOrEqual(why.box + 0.5);

    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll, `page is ${scroll}px wide in a ${client}px window`).toBeLessThanOrEqual(client);
  });
}
