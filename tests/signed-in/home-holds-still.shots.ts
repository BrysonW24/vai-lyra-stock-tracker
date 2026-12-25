import { homeHoldsStill, pressAsTheTourCloses, READERS, WIDTHS } from '../e2e/holds-still';
import { test } from '../e2e/support';

/** A visitor looking around the main site, where the lost tap was found. The rest is in tests/e2e/holds-still.ts. */
for (const width of WIDTHS) {
  for (const reader of READERS) test(`a visitor's Home holds still for ${reader.who} at ${width}`, ({ browser }) => homeHoldsStill(browser, reader, width, 'accounts'));
  test(`a visitor's press as the quick tour closes lands where it was aimed at ${width}`, ({ browser }) => pressAsTheTourCloses(browser, width, 'accounts'));
}
