import { expectLabelsAndTargetsFit } from './label-fit';
import { test } from './support';

/**
 * Row 565 (V5B-089 and the measured walk of v0.184.0): on /small-caps and /themes, labels were cut
 * at 375px (score-bar labels in a 52px box, three tiles in 89px, theme names in 94px) and chips,
 * dossier links and the help button were 28 to 34px high. Measured here, not read from class names.
 */
for (const width of [320, 375]) {
  for (const route of ['/small-caps', '/themes', '/themes/agi-infrastructure']) {
    test(`labels and targets fit at ${width}px: ${route}`, async ({ page }) => {
      await expectLabelsAndTargetsFit(page, route, width);
    });
  }
}
