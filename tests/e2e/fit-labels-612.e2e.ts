import { expectLabelsFit } from './label-fit';
import { test } from './support';

/**
 * Row 612 (walk of v0.192.0): labels were cut on /small-caps (Backing, Evidence, Bottleneck in a 52px
 * box) and /themes at 768px and up, the ticker's "hist -0.41" line at 375px, and /education at 375px.
 * They now wrap or have room; nothing is truncated. Measured in the page, not read from class names.
 */
const CASES: Array<[string, number[]]> = [
  ['/small-caps', [768, 1280]],
  ['/themes', [768, 1280]],
  ['/themes/agi-infrastructure', [375, 768, 1280]],
  ['/', [768, 1280]],
  ['/tickers/NVDA', [375]],
  ['/education', [375]],
];

for (const [route, widths] of CASES) {
  for (const width of widths) {
    test(`labels fit at ${width}px: ${route}`, async ({ page }) => {
      await expectLabelsFit(page, route, width);
    });
  }
}
