import { homeHoldsStill, pressAsTheTourCloses, READERS, WIDTHS, type Reader } from '../e2e/holds-still';
import { test } from '../e2e/support';
import { reader, signIn } from './session';

/** A visitor looking around the main site, where the lost tap was found, and the stand-in's own readers. The rest is in tests/e2e/holds-still.ts. */
const NEW = reader('new-reader@example.test');
const PART_WAY = reader('alerts-reader@example.test');
const SIGNED_IN: Reader[] = [
  { who: 'a new account', kept: {}, row: true, telegram: true, signIn: (page) => signIn(page, NEW) },
  { who: 'an account that put the setup row away', kept: { 'lyra.tourSeen': 'true', 'lyra.setupChecklistDismissed': 'true' }, row: false, telegram: true, signIn: (page) => signIn(page, NEW) },
  { who: 'an account that closed the Telegram card', kept: { 'lyra.tourSeen': 'true', 'lyra.telegramOffer.dismissed': '1' }, row: true, telegram: false, signIn: (page) => signIn(page, NEW) },
  {
    who: 'an account part way through, with its own answers kept here',
    kept: {
      'lyra.tourSeen': 'true',
      [`lyra.onboarding.summary:${PART_WAY.id}`]: JSON.stringify({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, skipped: ['profile', 'capital'] }),
    },
    row: true,
    telegram: true,
    signIn: (page) => signIn(page, PART_WAY),
  },
];

for (const width of WIDTHS) {
  for (const person of READERS) test(`a visitor's Home holds still for ${person.who} at ${width}`, ({ browser }) => homeHoldsStill(browser, person, width, 'accounts'));
  for (const person of SIGNED_IN) test(`Home holds still for ${person.who} at ${width}`, ({ browser }) => homeHoldsStill(browser, person, width, 'accounts'));
  test(`a visitor's press as the quick tour closes lands where it was aimed at ${width}`, ({ browser }) => pressAsTheTourCloses(browser, width, 'accounts'));
}
