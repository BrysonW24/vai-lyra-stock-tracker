import { SESSION_OPEN_NOTE_CLASS, sessionOpenNoteText } from '../../src/components/tickers/session-open-note-text';
import { asReturningVisitor, expect, stubTickerLookup, test } from './support';

/**
 * The "Session open" line is only drawn while an exchange is trading, so the page cannot be relied on to
 * show it when CI runs. This puts the shipped line (the same class string and wording the component uses)
 * into the real ticker page, inside its own main column and styles, and MEASURES it at 320 and 375: wider
 * than the screen, clipped, or cut with an ellipsis all fail. Row 573.
 */
for (const width of [320, 375]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 812 } });

    test(`the Session open line is whole and readable at ${width}px`, async ({ page }) => {
      await asReturningVisitor(page);
      await stubTickerLookup(page);
      await page.goto('/tickers/NVDA');
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});

      const measured = await page.evaluate(
        ({ className, text }) => {
          const host = document.querySelector('main') ?? document.body;
          const note = document.createElement('p');
          note.className = className;
          note.textContent = text;
          host.prepend(note);
          const box = note.getBoundingClientRect();
          const style = getComputedStyle(note);
          const result = {
            right: box.right,
            left: box.left,
            height: box.height,
            lineHeight: parseFloat(style.lineHeight),
            fontSize: parseFloat(style.fontSize),
            clippedX: note.scrollWidth > note.clientWidth + 1,
            clippedY: note.scrollHeight > note.clientHeight + 1,
            textOverflow: style.textOverflow,
            whiteSpace: style.whiteSpace,
            overflowX: style.overflowX,
            fullText: note.textContent,
            viewport: window.innerWidth,
          };
          note.remove();
          return result;
        },
        { className: SESSION_OPEN_NOTE_CLASS, text: sessionOpenNoteText('2026-12-09') },
      );

      expect(measured.fullText).toBe('Session open: score and volume judged on the last full day (Wed 9 Dec)');
      // Running copy in <main> reads at 14px on a phone (globals.css); never under the 12px floor.
      expect(measured.fontSize).toBeGreaterThanOrEqual(12);
      expect(measured.left).toBeGreaterThanOrEqual(0);
      expect(measured.right).toBeLessThanOrEqual(measured.viewport);
      expect(measured.clippedX).toBe(false);
      expect(measured.clippedY).toBe(false);
      expect(measured.textOverflow).not.toBe('ellipsis');
      expect(measured.whiteSpace).not.toBe('nowrap');
      expect(measured.overflowX).toBe('visible');
      // At these widths the sentence cannot fit on one line, so it has to wrap rather than be cut.
      expect(measured.height).toBeGreaterThan(measured.lineHeight * 1.5);
    });
  });
}
