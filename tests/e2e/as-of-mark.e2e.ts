import { AS_OF_MARK_CLASS, asOfMarkText } from '../../src/components/tickers/session-open-note-text';
import { asReturningVisitor, expect, stubTickerLookup, test } from './support';

/**
 * The "as of Wed 9 Dec" mark only appears while a session is open, so CI cannot rely on it being drawn. This puts the
 * shipped mark (the same class string and wording the component uses) into the REAL Home page and the REAL signal drawer
 * and MEASURES it at 320 and 375: under 12px, wider than the screen, clipped, or cut with an ellipsis all fail.
 */
const MEASURE = ({ className, text, hostSelector }: { className: string; text: string; hostSelector: string }) => {
  const host = document.querySelector(hostSelector);
  if (!host) return { missingHost: true } as const;
  const line = document.createElement('p');
  line.style.margin = '0';
  const mark = document.createElement('span');
  mark.className = className;
  mark.textContent = text;
  line.append(mark);
  host.prepend(line);
  const rects = [...mark.getClientRects()];
  const style = getComputedStyle(mark);
  const parent = getComputedStyle(line);
  const result = {
    missingHost: false,
    fontSize: parseFloat(style.fontSize),
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
    viewport: window.innerWidth,
    clippedX: line.scrollWidth > line.clientWidth + 1,
    textOverflow: parent.textOverflow,
    whiteSpace: parent.whiteSpace,
    overflowX: parent.overflowX,
    text: mark.textContent,
  } as const;
  line.remove();
  return result;
};

for (const width of [320, 375]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 812 } });

    for (const [name, url, open, host] of [
      ['Home', '/', false, 'main'],
      ['the signal drawer', '/radar?signal=NVDA', true, '[role="dialog"]'],
    ] as const) {
      test(`the as-of mark is 12px, whole and uncut on ${name} at ${width}px`, async ({ page }) => {
        await asReturningVisitor(page);
        await stubTickerLookup(page);
        await page.goto(url);
        if (open) await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
        await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
        const measured = await page.evaluate(MEASURE, { className: AS_OF_MARK_CLASS, text: asOfMarkText('2026-12-09'), hostSelector: host });
        expect(measured.missingHost, `${host} not found on ${url}`).toBe(false);
        if (measured.missingHost) return;
        expect(measured.text).toBe('as of Wed 9 Dec');
        expect(measured.fontSize).toBe(12);
        expect(measured.left).toBeGreaterThanOrEqual(0);
        expect(measured.right).toBeLessThanOrEqual(measured.viewport);
        expect(measured.clippedX).toBe(false);
        expect(measured.textOverflow).not.toBe('ellipsis');
        expect(measured.whiteSpace).not.toBe('nowrap');
      });
    }
  });
}
