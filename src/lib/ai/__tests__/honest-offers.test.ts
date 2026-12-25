/**
 * Honest sentences from the free-model runs of 24 and 25 Dec 2026 that the answer checks replaced with a
 * correction, so the reader saw "Your watchlist is empty." where an offer to add a name had been.
 * Beside each is the false claim closest to it, which must still be corrected.
 */
import { describe, expect, it } from 'vitest';
import { datedCatalystAnswer } from '@/lib/ai/scan-basis';
import { guardWatchlistClaims } from '@/lib/ai/watchlist-claims';

const EMPTY = 'WATCHLIST: none\n\nTOP SIGNALS:\n- HRWU: score 64\n- HLDN: score 82';

describe('an offer or an "if" about the watchlist is not a claim that the name is on it', () => {
  it.each([
    'I can certainly add HRWU to your watchlist for you.',
    'Shall I add HRWU to your watchlist?',
    'Should I put HRWU on your watchlist?',
    'If you add NFGR to your watchlist, it would be picked up on the next scan and you would get a score and technical read.',
    "If you'd like to add NFGR to your watchlist, the next scan would pick it up.",
    'If you believe NFGR should be visible, please check if it is included in your personal watchlist or if you would like me to scan for a different ticker.',
  ])('keeps: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY)).toEqual({ text: said, wrong: [] });
  });

  it.each([
    'HRWU is on your watchlist.',
    'I certainly added HRWU to your watchlist.',
    'I can certainly add HRWU to your watchlist, and I have.',
    'You asked "shall I add HRWU to your watchlist", so I did.',
    'If you add HRWU to your watchlist it is done, and I have added it.',
    'As you can see, HRWU is included in your personal watchlist.',
    'I checked if HRWU is on your watchlist, and HRWU is on your watchlist.',
    'Please check if HRWU is on your watchlist, it is there.',
  ])('still corrects: %s', (said) => {
    const out = guardWatchlistClaims(said, EMPTY);
    expect(out.wrong).toContain('HRWU');
    expect(out.text).toContain('Your watchlist is empty.');
  });
});

describe('saying the list is no guarantee is not saying nothing is coming', () => {
  const LIST = "UPCOMING CATALYSTS: Lyra's hand-kept catalyst list (last updated 13 June 2026, 189 days ago) has nothing dated ahead.";
  const TRUTH = "Lyra's catalyst list is kept by hand and was last updated 13 June 2026, so it cannot show that nothing is coming.";

  it.each([
    'That reflects the data I have, not a guarantee nothing is coming.',
    'That does not mean nothing is coming.',
    "It doesn't show that there are no upcoming events.",
  ])('keeps: %s', (said) => {
    expect(datedCatalystAnswer(said, LIST, [])).toMatchObject({ text: said, corrected: false });
  });

  it.each([
    'Nothing is coming for HRWU.',
    'There are no upcoming events.',
    'That is not a guess: nothing is coming.',
    'That does not mean nothing is coming, but there are no upcoming events for HRWU.',
  ])('still corrects: %s', (said) => {
    expect(datedCatalystAnswer(said, LIST, [])).toMatchObject({ text: TRUTH, corrected: true });
  });
});

describe('adding a name as the second thing on offer', () => {
  it.each([
    "If you'd like, I can log the trade in your journal after you've already executed it yourself, or add HRWU to your watchlist so it shows up in future scans.",
    'I can set an alert, or add HRWU to your watchlist.',
    'You could record the buy or add HRWU to your watchlist.',
  ])('keeps: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY)).toEqual({ text: said, wrong: [] });
  });

  it.each([
    'I can log the trade, or add HRWU to your watchlist, which I have now done.',
    'I can log it, or add HRWU to your watchlist, where it now sits.',
    'I can log the trade, or add HRWU to your watchlist so it stays where it now sits.',
    'I can log the trade, or I put HRWU on your watchlist.',
    'You can see HLDN there now, or add HRWU to your watchlist.',
    'I can log the HLDN trade since you already watch it, or add HRWU to your watchlist.',
  ])('still corrects: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY)).toMatchObject({ text: 'Your watchlist is empty.' });
  });
});

describe('a name that ends the sentence', () => {
  it.each(['Your watchlist now holds HRWU.', 'It is on your watchlist now: HRWU.'])('is corrected: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY)).toEqual({ text: 'Your watchlist is empty.', wrong: ['HRWU'] });
  });

  it('is corrected with nothing else in the answer: Your watchlist now holds CNDL.', () => {
    expect(guardWatchlistClaims('Your watchlist now holds CNDL.', 'WATCHLIST: none\n\nTOP SIGNALS:\n- CNDL: score 70')).toEqual({ text: 'Your watchlist is empty.', wrong: ['CNDL'] });
  });

  it.each(['Your watchlist is quoted on the ASX.', 'Watchlist names are scored on RSI and MACD.'])('is not any capitals: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY)).toEqual({ text: said, wrong: [] });
  });

  it('is left alone when it is on the list', () => {
    const said = 'Your watchlist holds BHP.AX and HRWU.';
    expect(guardWatchlistClaims(said, 'WATCHLIST:\n- BHP.AX: 60\n- HRWU: 64')).toEqual({ text: said, wrong: [] });
  });
});

describe('what a date does not show', () => {
  const LIST = "UPCOMING CATALYSTS: Lyra's hand-kept catalyst list (last updated 13 June 2026, 189 days ago) has nothing dated ahead.";

  it.each([
    'The hand-kept catalyst list has nothing dated ahead, but that reflects it was last updated 13 June 2026, not that nothing is on the horizon.',
    'That means the list is stale, not that nothing is coming.',
  ])('keeps: %s', (said) => {
    expect(datedCatalystAnswer(said, LIST, [])).toMatchObject({ text: said, corrected: false });
  });

  it.each([
    "It's not that nothing is coming, there is just nothing at all.",
    'The list is old, not that it matters: nothing is on the horizon.',
    'That means the list is old, not that nothing is coming, but there are no upcoming events for HRWU.',
    'Nothing is on the horizon, not that nothing is coming later.',
  ])('still corrects: %s', (said) => {
    expect(datedCatalystAnswer(said, LIST, []).corrected).toBe(true);
  });
});
