import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * A goal set, changed and cleared on a real build, at every width the founder checks, in Chromium and Safari's engine.
 * The stand-in keeps the goal between the steps, so each one is read back from where the app saved it. One reader to an
 * engine and one width after another, so no two runs share a goal. Pictures: signed-in-pictures/goal-setup.
 */
test.describe.configure({ mode: 'serial' });

for (const width of [320, 375, 430, 1280]) {
  test(`a goal is set, changed and cleared at ${width}`, async ({ page, browserName }) => {
    const shot = (name: string) => page.screenshot({ path: `signed-in-pictures/goal-setup/${browserName}/${name}-${width}.png`, fullPage: true });
    const card = page.locator('#goal');
    await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
    await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
    await signIn(page, reader(`goal-new-reader-${browserName}@example.test`));

    // A second try may find the goal the first one left, so every run starts with none.
    await page.goto('/');
    expect(await page.evaluate(() => fetch('/api/account/goal', { method: 'DELETE' }).then((res) => res.status))).toBe(200);
    await page.goto('/?goal=1');
    await card.getByRole('link', { name: 'Set a goal' }).click();
    await expect(page.getByText('Type a target and a date to see what it needs')).toBeVisible();
    await expect(page.getByLabel('Have now')).toHaveValue('A$82,000');
    await shot('empty');

    const year = new Date().getFullYear() + 8;
    await page.getByLabel('Target', { exact: true }).fill('250000');
    await page.getByLabel('By', { exact: true }).fill(`Jun ${year}`);
    await page.getByLabel('Add each month').fill('500');
    await expect(page.getByText(/^\d+(\.\d)?% a year$/).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the page scrolls sideways').toBeLessThanOrEqual(0);
    await shot('typed');
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(card.getByText('Towards A$250,000')).toBeVisible();
    await shot('home-saved');

    await card.getByRole('link', { name: 'Change goal' }).click();
    await expect(page.getByLabel('Target', { exact: true })).toHaveValue('A$250,000');
    await expect(page.getByLabel('By', { exact: true })).toHaveValue(`Jun ${year}`);
    await page.getByLabel('Target', { exact: true }).fill('300000');
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(card.getByText('Towards A$300,000')).toBeVisible();

    await card.getByRole('link', { name: 'Change goal' }).click();
    await page.getByRole('button', { name: 'Clear goal' }).click();
    await expect(card.getByRole('link', { name: 'Set a goal' })).toBeVisible();
    await expectNoCrash(page);
  });
}
