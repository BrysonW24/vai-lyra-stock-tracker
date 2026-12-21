import { asReturningVisitor, expect, test } from './support';

/** What only a browser can say about the wide sheet: how wide it is, and where it sits. */
for (const width of [320, 768, 1280]) {
  test(`the wide sheet fits at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    await page.getByRole('button', { name: 'Open the wide sheet' }).click();

    const sheet = page.getByRole('dialog', { name: 'Example: a wide sheet' });
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    // The whole phone's width, at its foot; on a wide screen up to 760px, centred, with the page at both sides.
    expect(Math.round(box.width)).toBe(width < 768 ? width : Math.min(760, width - 32));
    expect(Math.abs(box.x * 2 + box.width - width)).toBeLessThanOrEqual(1);
    if (width < 768) expect(Math.round(box.y + box.height)).toBe(800);

    const [form, look] = await Promise.all(['Example: the form', 'Example: what it will look like'].map((text) => sheet.getByText(text).boundingBox()));
    expect(look!.x > form!.x).toBe(width >= 768);

    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });
}
