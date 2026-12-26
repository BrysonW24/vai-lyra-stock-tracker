import { DATED, homeHoldsStill, movedCardHoldsStill, MOVERS, portfolioCardHoldsStill, pressAsTheTourCloses, READERS, WIDTHS } from './holds-still';
import { test } from './support';

/** Without accounts, as Solo ships. The rest is in ./holds-still. */
for (const width of WIDTHS) {
  for (const reader of READERS) test(`Home holds still for ${reader.who} at ${width}`, ({ browser }) => homeHoldsStill(browser, reader, width, 'solo'));
  for (const reader of DATED) test(`Home's first card holds still as its figures are read for ${reader.who} at ${width}`, ({ browser }) => portfolioCardHoldsStill(browser, reader, width));
  for (const reader of MOVERS) test(`What moved is one height from the first drawing to its figures for ${reader.who} at ${width}`, ({ browser }) => movedCardHoldsStill(browser, reader, width));
  test(`a press as the quick tour closes lands where it was aimed at ${width}`, ({ browser }) => pressAsTheTourCloses(browser, width, 'solo'));
}
