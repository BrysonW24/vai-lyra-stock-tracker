/**
 * An offer that goes on to say the name is there, with the ticker or the reader as the subject
 * (found by Lyra-check-a on 24 Dec 2026, reading #1790). The same words are true, and stay, when the
 * name really is on the reader's list.
 */
import { describe, expect, it } from 'vitest';
import { guardWatchlistClaims } from '@/lib/ai/watchlist-claims';

const SIGNALS = '\n\nTOP SIGNALS:\n- HRWU: score 64\n- HLDN: score 82\n- CNDL: score 78';
const EMPTY = `WATCHLIST: none${SIGNALS}`;
const HOLDS_HLDN = `WATCHLIST:\n- HLDN: score 82${SIGNALS}`;

const OFFERS = ['I can add HRWU to your watchlist', 'I can certainly add HRWU to your watchlist', 'If you add HRWU to your watchlist'];
const FALSE_ENDINGS = [
  ', HRWU is already there.',
  ', and HRWU is there now.',
  ', HRWU is there.',
  ', and HRWU has already been added.',
  ', and HRWU is now on your list.',
  ', and HRWU is now on your list for the next scan.',
  ', you are already tracking it.',
  ', and you already have it.',
  ' alongside HLDN, which you already watch.',
  ', it will join HLDN and CNDL.',
  ', it will join CNDL on your list.',
  ' - added.',
];

describe('an offer that says it has happened is corrected, whoever the subject is', () => {
  it.each(OFFERS.flatMap((offer) => FALSE_ENDINGS.map((ending) => offer + ending)))('corrects: %s', (said) => {
    const out = guardWatchlistClaims(said, EMPTY);
    expect(out.wrong).toContain('HRWU');
    expect(out.text).toBe('Your watchlist is empty.');
  });
});

describe('what is true, or still to come, stays', () => {
  it.each([
    'I can add HRWU to your watchlist alongside HLDN, which you already watch.',
    'I can add HRWU to your watchlist; HLDN is already there.',
    'I can add HRWU to your watchlist, and it will join HLDN.',
  ])('keeps, with HLDN on the list: %s', (said) => {
    expect(guardWatchlistClaims(said, HOLDS_HLDN)).toEqual({ text: said, wrong: [] });
  });

  it.each([
    'I can add HRWU to your watchlist, and HRWU is set to report on Wednesday.',
    'If you add HRWU to your watchlist, HRWU is added to the next scan.',
    'I can add HRWU to your watchlist, and it is saved once you confirm.',
    'Shall I add HRWU to your watchlist?',
    'I can add HRWU to your watchlist, you already have it in your portfolio.',
    'You already have it in your portfolio, but I can add HRWU to your watchlist.',
    'Would you like me to add HRWU to your watchlist, as you already follow that sector?',
    'I can add HRWU to your watchlist, and HLDN is there in the scan at 82.',
    'I can add HRWU to your watchlist: HLDN is already tracked by the scan.',
    'I can add HRWU to your watchlist, and CNDL is there, scoring 78.',
    'If you add HRWU to your watchlist, it will join CNDL in the next scan.',
    'If you add HRWU to your watchlist, it would sit beside HLDN and CNDL in the scan table.',
    'I can add HRWU to your watchlist, and HLDN is now on the list of top signals.',
    'I can add HRWU to your watchlist, and CNDL is already on the list of top signals at 78.',
    'I can add HRWU to your watchlist alongside HLDN, which you already follow in the scan.',
  ])('keeps, with an empty list: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY)).toEqual({ text: said, wrong: [] });
  });
});
