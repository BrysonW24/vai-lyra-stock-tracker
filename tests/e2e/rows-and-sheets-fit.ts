import { asReturningVisitor, expect, test } from './support';

/**
 * On a phone a holding's name broke in the middle of a word beside its figure and bell, its ticker was cut, and a
 * sheet opened from a list with gaps left a strip of page undimmed above it (25 Dec). Run by the phone and by Safari.
 */
export function rowsAndSheetsFit() {
  for (const width of [320, 375, 430]) {
    test(`a row with a bell keeps its ticker and every word of its name whole, and a sheet dims the whole page, at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await asReturningVisitor(page);
      await page.goto('/visual-library');

      const row = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Alerts on for CBA.AX' }) });
      const name = row.getByText('Example Commonwealth Corporation', { exact: true });
      await name.scrollIntoViewIfNeeded();
      // How many lines each word is drawn on.
      const lines = await name.evaluate((el) => {
        const text = el.firstChild as Text;
        return [...text.data.matchAll(/\S+/g)].map((word) => {
          const range = document.createRange();
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          return range.getClientRects().length;
        });
      });
      expect(lines).toEqual([1, 1, 1]);
      const cut = await row.getByText('CBA.AX', { exact: true }).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(cut).toBeLessThanOrEqual(0);
      const box = (await row.boundingBox())!;
      const bell = (await row.getByRole('button', { name: 'Alerts on for CBA.AX' }).boundingBox())!;
      const figure = (await row.getByText('A$4,833', { exact: true }).boundingBox())!;
      expect(figure.x + figure.width).toBeLessThanOrEqual(bell.x + 8);
      expect(bell.x + bell.width).toBeLessThanOrEqual(box.x + box.width + 13);

      await page.getByRole('button', { name: 'Remove NVDA', exact: true }).click();
      const cover = (await page.getByRole('dialog', { name: 'Remove NVDA?' }).locator('xpath=..').boundingBox())!;
      expect([cover.x, cover.y, cover.width, cover.height]).toEqual([0, 0, width, 800]);
    });
  }
}
