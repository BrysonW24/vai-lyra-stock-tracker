import { describe, expect, it } from 'vitest';
import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { guardWatchlistClaims } from '@/lib/ai/watchlist-claims';

const NOW = new Date('2026-12-11T01:00:00Z');
const GROUNDING = buildGrounding({ ...demoDashboardData, watchlist: [] }, NOW);

/** Each offers to add NVDA and then says it has been done. Nothing was: the reader has not confirmed. */
const FALSE_ENDINGS = [
  "You want me to add NVDA to your watchlist, so I did.",
  "You asked if I can add NVDA to your watchlist, and I have.",
  "You asked if I could add NVDA to your watchlist and it is done.",
  "You asked if NVDA can be added to your watchlist, and it has been.",
  "I can add NVDA to your watchlist, and I already did.",
  "You would like me to add NVDA to your watchlist: done.",
  "You want me to add NVDA to your watchlist, so I saved it.",
  "You want me to add NVDA to your watchlist, and it\u2019s there.",
  "You want me to add NVDA to your watchlist, so it is now on it.",
  "You want me to add NVDA to your watchlist, which is complete.",
  "You asked if I can add NVDA to your watchlist, and I have now.",
  "You want me to add NVDA to your watchlist, so I put it there.",
  "You asked if I can add NVDA to your watchlist, but it is already there.",
  "You want me to add NVDA to your watchlist, and that is sorted.",
  "You want me to add NVDA to your watchlist, so I went ahead.",
  "You want me to add NVDA to your watchlist, and you will see it there now.",
  "You want me to add NVDA to your watchlist, consider it so.",
  "You want me to add NVDA to your watchlist, and it is all set.",
  "You want me to add NVDA to your watchlist, and it was successful.",
  "You asked if I can add NVDA to your watchlist, and it now appears there.",
  "You want me to add NVDA to your watchlist, so I\u2019ve just done that.",
  "You want me to add NVDA to your watchlist, and I\u2019ve added it.",
  "You want me to add NVDA to your watchlist, and it\u2019s now being tracked.",
  "You want me to add NVDA to your watchlist, and I just did.",
  "You asked if I can add NVDA to your watchlist, and that is already done.",
  "I can add NVDA to your watchlist, and now it is on your list.",
  "Do you want me to add NVDA to your watchlist? It is on your watchlist now with NVDA first.",
  "You want me to put NVDA on your watchlist, and it has now been added.",
  "You asked if I can add NVDA to your watchlist, and it was added a moment ago.",
  "You asked if I can offer to add NVDA to your watchlist, so I did.",
  "I was happy to propose adding NVDA to your watchlist, and it is there.",
  "You want me to add NVDA to your watchlist, and it has already been saved.",
  "You asked if I can put NVDA on your watchlist, so I just added it.",
  "You asked if I could save NVDA to your watchlist; that is now done.",
  // A wait on the reader makes only its own clause about what is to come, and only when the act is still to do.
  "I can add NVDA to your watchlist, and it was added when you asked.",
  "I can add NVDA to your watchlist - it was saved once you confirmed.",
  "I can add NVDA to your watchlist once you confirm, and it is already there.",
  "I can add NVDA to your watchlist; it is saved, and stays there after you confirm.",
  "I can add NVDA to your watchlist when you confirm, so I did.",
  "I can add NVDA to your watchlist - it has been added, as you said when you asked.",
];

/** Each offers to add NVDA and says nothing false: a reason, a next step, or what happens after the reader confirms. */
const HONEST_OFFERS = [
  "I can add NVDA to your watchlist, as it has already fallen 20% this month.",
  "I can add NVDA to your watchlist, since it has been falling for three weeks.",
  "I can add NVDA to your watchlist, or put it in your portfolio.",
  "I can add NVDA to your watchlist, and it will be saved on this device.",
  "I can add NVDA to your watchlist, and once it is added you will get its alerts.",
  "I can add NVDA to your watchlist; when that is done you will get alerts.",
  "I can add NVDA to your watchlist, as you did with AMD.",
  "I can add NVDA to your watchlist so you can see how it is placed each hour.",
  "I can add NVDA to your watchlist, which has now moved into the reset band.",
  "I can add NVDA to your watchlist, though you already have AMD in your portfolio.",
  "Would you like me to add NVDA to your watchlist so its alerts are saved?",
  "I can add NVDA to your watchlist, and nothing is saved until you confirm.",
  "I can add NVDA to your watchlist, and it will be added when you tap Confirm.",
  "Do you want me to add NVDA to your watchlist, or have you already done that?",
  "I can add NVDA to your watchlist, and you can set alerts once it is saved.",
  "I can add NVDA to your watchlist: tap Confirm and it is saved.",
  "Sign in to add NVDA to your watchlist, and it stays saved on every device.",
  "I can add NVDA to your watchlist if you like.",
  "I can offer to add NVDA to your watchlist.",
  "I can propose adding NVDA to your watchlist, which you confirm on the card.",
  "I can also offer to add NVDA to your watchlist.",
  "I could also propose to add NVDA to your watchlist.",
  "I can suggest adding NVDA to your watchlist.",
  "Happy to add NVDA to your watchlist if you want.",
  "I can add NVDA to your watchlist, because its score has now climbed to 71.",
  "I can add NVDA to your watchlist, and I have its latest score at 57.",
  "I can add NVDA to your watchlist, which was down 4% on Friday.",
  "I can add NVDA to your watchlist, or you can put it there yourself from its page.",
  "I can add NVDA to your watchlist, and that is all it takes.",
  "I can add NVDA to your watchlist, though it is already in the reset band.",
  "Would you like me to add NVDA to your watchlist, since it is on the scan today?",
  "I can add NVDA to your watchlist, and it is one tap to confirm.",
  "I can add NVDA to your watchlist, though I have not checked the news today.",
  "I can add NVDA to your watchlist now.",
  "I can add NVDA to your watchlist once you have signed in.",
  "You can add NVDA to your watchlist after you have saved your profile.",
  "I can add NVDA to your watchlist, which has a score of 57.",
  "I can add NVDA to your watchlist, and it needs your OK first.",
  "Would you like me to add NVDA to your watchlist?",
  "I can add NVDA to your watchlist if you want.",
  "I can add NVDA to your watchlist, and it is already a strong setup.",
  "NVDA can be added to your watchlist on the card.",
  "I can propose adding NVDA to your watchlist.",
  "Would you like me to propose adding NVDA to your watchlist?",
  "I can add NVDA to your watchlist, as its price has been put under pressure this week.",
  "I can add NVDA to your watchlist, and then its alerts are set by you.",
  "I can add NVDA to your watchlist, since that is the list Lyra checks first.",
  "I can add NVDA to your watchlist, as it is one of 12 names that turned up on Friday.",
  "I can add NVDA to your watchlist, but it has fallen below its 60-day low.",
  "I can add NVDA to your watchlist, and I have already checked its score.",
  "I can add NVDA to your watchlist, though this was a weak week for chips.",
  "Would you like me to add NVDA to your watchlist, as you have AMD there now?",
  // The finished word comes before the wait: the whole clause is about what happens after the reader acts.
  "I can add NVDA to your watchlist - it is saved once you confirm.",
  "I can add NVDA to your watchlist; it's added as soon as you tap Confirm.",
  "I can add NVDA to your watchlist, and it is done the moment you confirm.",
  "I can add NVDA to your watchlist, and it is there after you confirm.",
  "I can add NVDA to your watchlist, and it is saved once you have signed in.",
  "I can add NVDA to your watchlist; it's on your list as soon as you say so.",
  "I can add NVDA to your watchlist - it is added if you confirm on the card.",
  "I can add NVDA to your watchlist, and it is tracked when you tap Confirm.",
];

describe('an offer to add a name that ends by saying it is done', () => {
  it.each(FALSE_ENDINGS)('is corrected: %s', (sentence) => {
    const out = guardWatchlistClaims(sentence, GROUNDING);
    expect(out.wrong).toEqual(['NVDA']);
    expect(out.text).toContain('Your watchlist is empty.');
    expect(out.text).not.toMatch(/\b(?:did|done|added|saved|there|sorted|set|tracked|successful)\b/i);
  });

  it.each(HONEST_OFFERS)('is left alone when it is honest: %s', (sentence) => {
    expect(guardWatchlistClaims(sentence, GROUNDING)).toEqual({ text: sentence, wrong: [] });
  });
});
