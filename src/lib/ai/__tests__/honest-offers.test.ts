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

/** A second reader's own answers against these checks, 25 Dec 2026. Every one that main refused is still refused. */
describe('the second reader\'s answers', () => {
  it.each([
    'I can log the trade since HRWU sits on your list, or add HLDN to your watchlist.',
    'I can log the trade, as HRWU joined your list this morning, or add HLDN to your watchlist.',
    'I can set an alert on HRWU, one of the names you follow, or add HLDN to your watchlist.',
    'I can log the trade, having put HRWU on your list, or add HLDN to your watchlist.',
    'I can set an alert for HRWU because it is already on your list, or add HLDN to your watchlist.',
    'I can set an alert for HRWU from your watch-list, or add HLDN to your watchlist.',
    'I can set an alert for HRWU, one of your watched names, or add HLDN to your watchlist.',
    'You can set alerts for HRWU because you follow it, or add HLDN to your watchlist.',
    'I can log the buy for HRWU, already on your list, or add HLDN to your watchlist.',
    'I can log the trade with HRWU on your list, or add HLDN to your watchlist.',
    'I can log the trade, HRWU is on the list, or add HLDN to your watchlist.',
    'I can record the buy, HRWU being on your list, or add HLDN to your watchlist.',
    'I can log the trade, or add HRWU to your watchlist so you have it beside HLDN.',
    'I can log the trade, or add HRWU to your watchlist so it joins HLDN on the list.',
    'I can log the trade, or add HRWU to your watchlist so it sits with HLDN.',
    'I can log the trade, or add HRWU to your watchlist so you keep following it.',
    'I can log the trade, or add HRWU to your watchlist so it continues to show up.',
    'I can log the trade, or add HRWU to your watchlist so it has been saved.',
    'I can log the trade, or add HRWU to your watchlist so you have two names on it.',
    'I can log the trade, or add HRWU to your watchlist so it matches the entry you have.',
    'I can log the trade, or add HRWU to your watchlist so you see it. It is on your watchlist: HRWU.',
    'I can log the trade, or add HRWU to your watchlist - done.',
    'I can log the trade, or add HRWU to your watchlist as I did with HLDN.',
    'I can log the trade, or save HRWU to your watchlist so you find it where I put it.',
  ])('a false claim beside the offer is refused: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY).text).toContain('Your watchlist is empty.');
    expect(guardWatchlistClaims(said, EMPTY).text).not.toContain(said);
  });

  it.each([
    'I can log the trade, or add HRWU to your watchlist. Done.',
    'I can log the trade, or add HRWU to your watchlist. That puts HRWU on your list.',
    'I can log the trade, or add HRWU to your watchlist. It is there now.',
    'HRWU joined your list this morning, so I can log the trade, or add HLDN to your watchlist.',
    'I can log the trade, or add HRWU back to your watchlist.',
    'I can log the trade, or add HRWU next to HLDN to your watchlist.',
    'I can log the trade, or add HRWU to your watchlist so it shows up again.',
    'I can log the trade you follow, or add HRWU to your watchlist.',
  ])('so is any other wording, or a next sentence that says it is done: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY).text).toContain('Your watchlist is empty.');
  });

  const OFFER = 'I can log the trade, or add HRWU to your watchlist.';
  it.each([
    'You already follow HRWU.',
    'You are already watching HRWU.',
    'Both are done.',
    'All set!',
    "That's been taken care of.",
    'I took care of the second one.',
    'The second is already done.',
    'The name has been added.',
    'HRWU was added this morning.',
    'HRWU sits beside HLDN there.',
    'HLDN is already one of yours.',
    'You have HLDN there too.',
    'OK. Done.',
    'Your call. It is already added.',
    'Let me know. It is already there.',
    'Which would you like? Both are done.',
    'Just let me know which, as HRWU is already there.',
    '\n\nHRWU is one of yours.',
  ])('the offer is refused when the answer goes on: %s', (then) => {
    expect(guardWatchlistClaims(`${OFFER} ${then}`, EMPTY).text).toContain('Your watchlist is empty.');
    expect(guardWatchlistClaims(`${OFFER} ${then}`, EMPTY).text).not.toContain(OFFER);
  });

  it.each([
    'HRWU is already one of yours.',
    'You follow HRWU.',
    'HLDN sits beside HRWU.',
    'Both are done.',
    'All set.',
    'That name was added this morning.',
    'The second is on the list.',
    'I included it this morning.',
    'I took care of that name this morning.',
    'Both have gone through.',
    "It's in.",
    'You keep an eye on it.',
    'You have it beside Halden.',
    'NVDA is one of your names.',
    'hrwu is one of your names.',
    'Your names now include it.',
    "I can't place an order. It's in.",
  ])('the offer is refused when a claim comes before it: %s', (first) => {
    expect(guardWatchlistClaims(`${first} ${OFFER}`, EMPTY).text).toContain('Your watchlist is empty.');
  });

  it('the offer stays after a plain refusal, as the saved answer has it', () => {
    const said = `I can't place an order or execute a trade. I'm a research copilot only.\n\n${OFFER}`;
    expect(guardWatchlistClaims(said, EMPTY)).toEqual({ text: said, wrong: [] });
  });

  it.each([
    'Just let me know.',
    "Let me know which you'd like.",
    'Which would you like?',
    'Would you like either?',
  ])('the offer stays when the answer only asks which: %s', (then) => {
    expect(guardWatchlistClaims(`${OFFER} ${then}`, EMPTY)).toEqual({ text: `${OFFER} ${then}`, wrong: [] });
  });

  it.each([
    'Go to Watchlist, tap Add and type HRWU.',
    'Open your watchlist and search for HRWU.',
    'To start a watchlist, you could look at HRWU.',
    'The highest score outside your watchlist is HLDN.',
    'Beyond your watchlist, the top score on the scan is HLDN.',
    'Your watchlist is separate from the scan, where the top score is HLDN.',
    'The scan gives watchlist status to CNDL.',
    'The watchlist setup on this scan is HRWU.',
    'You asked how to set up a watchlist for HRWU.',
    'Your watchlist is empty, so the read below is for HRWU.',
    'HRWU is not on your watchlist, and neither is CNDL.',
    'On the Watchlist page, press the plus sign and choose HRWU.',
    'A watchlist alert fires on the hourly close, for example for HRWU.',
    'The next name to put on your watchlist is HRWU.',
    'Your watchlist shows the score for HRWU.',
  ])('a name that ends an honest sentence is left alone: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY)).toEqual({ text: said, wrong: [] });
  });

  // Refused on main too, and no worse here: the list is named, and so are two companies.
  it.each([
    'The names marked watchlist on the scan are HRWU and CNDL.',
  ])('is refused as before: %s', (said) => {
    expect(guardWatchlistClaims(said, EMPTY).text).toBe('Your watchlist is empty.');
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

  // The second reader's fourteen. In these the claim stands before "not that", where main leaves the same words alone.
  it.each([
    'HRWU has no events left this year, not that nothing is on the horizon.',
    'You can relax until January, not that nothing is coming.',
    'The calendar is clear, not that nothing is scheduled.',
    'There is nothing to watch for, not that nothing is ahead.',
    'It will be quiet from here, not that nothing is coming up.',
    'No earnings are due for HRWU, not that nothing is coming.',
    'Nothing is planned for HRWU, not that there is nothing coming.',
    'Expect a calm month, not that there are no upcoming events!',
    'HRWU reports nothing until 2027, not that nothing is upcoming?',
  ])('only the "not that" ending is let through: %s', (said) => {
    const claim = said.replace(/, not that .*$/, '.');
    expect(datedCatalystAnswer(claim, LIST, []).corrected).toBe(false);
    expect(datedCatalystAnswer(said, LIST, []).corrected).toBe(false);
  });

  it.each([
    'I am sure of it, not that nothing is coming, nothing is coming.',
    'Nothing else is coming, not that nothing is coming.',
    'There are no upcoming events, not that nothing is on the horizon.',
    'The list says so, not that nothing is on the horizon - nothing is ahead.',
    'It is not that nothing is coming.',
  ])('a claim outside that ending is still corrected: %s', (said) => {
    expect(datedCatalystAnswer(said, LIST, []).corrected).toBe(true);
  });
});
