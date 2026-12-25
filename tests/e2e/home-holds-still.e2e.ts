import { homeHoldsStill, portfolioCardHoldsStill, pressAsTheTourCloses, READERS, WIDTHS } from './holds-still';
import { test } from './support';

/** Without accounts, as Solo ships. The rest is in ./holds-still. */
for (const width of WIDTHS) {
  for (const reader of READERS) test(`Home holds still for ${reader.who} at ${width}`, ({ browser }) => homeHoldsStill(browser, reader, width, 'solo'));
  test(`Home's first card holds still as its chart is read at ${width}`, ({ browser }) => portfolioCardHoldsStill(browser, width, 'solo'));
  test(`a press as the quick tour closes lands where it was aimed at ${width}`, ({ browser }) => pressAsTheTourCloses(browser, width, 'solo'));
}
