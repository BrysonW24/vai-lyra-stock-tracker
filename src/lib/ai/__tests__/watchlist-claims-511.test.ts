import { describe, expect, it } from 'vitest';
import { buildGrounding, buildSoloDeviceGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { guardWatchlistClaims, plainChips, watchlistFromGrounding } from '@/lib/ai/watchlist-claims';

const NOW = new Date('2026-12-11T01:00:00Z');
const emptyList = { ...demoDashboardData, watchlist: [] };

describe('row 511: an empty watchlist is said plainly and no scan name is called a watchlist entry', () => {
  it('the grounding says the list is empty and that the scan names are not it', () => {
    const g = buildGrounding(emptyList, NOW);
    expect(g).toMatch(/WATCHLIST: none added\./);
    expect(g).toMatch(/never call one a watchlist entry/);
    expect(watchlistFromGrounding(g)).toMatchObject({ present: true, symbols: new Set() });
  });

  it('a listed watchlist is read back from the grounding', () => {
    const g = buildGrounding(demoDashboardData, NOW);
    const { symbols } = watchlistFromGrounding(g);
    expect(symbols.size).toBe(Math.min(demoDashboardData.watchlist.length, 12));
  });

  it('replaces "NVDA is the only watchlist entry" when the watchlist is empty', () => {
    const g = buildGrounding(emptyList, NOW);
    const top = [...g.matchAll(/^- ([A-Z][A-Z0-9.]{0,5}):/gm)].map((m) => m[1])[0];
    const out = guardWatchlistClaims(`${top} is the only watchlist entry, but its RSI is 33.7 (below the band).`, g);
    expect(out.wrong).toContain(top);
    expect(out.text).toContain('Your watchlist is empty.');
    expect(out.text).not.toContain('only watchlist entry');
  });

  it('does not let an invented ticker become a watchlist entry', () => {
    const g = buildGrounding(emptyList, NOW);
    const out = guardWatchlistClaims('ZZZZ is the only watchlist entry.', g);
    expect(out).toEqual({ text: 'Your watchlist is empty.', wrong: ['ZZZZ'] });
  });

  it('uses the reader device list after sample data, including comma-delimited entries', () => {
    const g = `${buildGrounding(demoDashboardData, NOW)}\n${buildSoloDeviceGrounding({ holdings: [], watchlist: [{ symbol: 'BHP.AX', targetBuyPrice: 38 }] }, demoDashboardData)}`;
    expect(watchlistFromGrounding(g).symbols).toEqual(new Set(['BHP.AX']));
    expect(guardWatchlistClaims('NVDA is on your watchlist.', g).wrong).toContain('NVDA');
    expect(guardWatchlistClaims('BHP.AX is on your watchlist.', g).wrong).toEqual([]);
  });

  it('does not describe a private Solo watchlist as empty', () => {
    const g = `${buildGrounding(demoDashboardData, NOW)}\n${buildSoloDeviceGrounding({ withheld: true, holdings: [], watchlist: [] }, demoDashboardData)}`;
    expect(guardWatchlistClaims('NVDA is on your watchlist.', g).text).toContain("I can't see your watchlist");
  });

  it('leaves a true sentence, a denial and the scan status alone', () => {
    const g = buildGrounding(emptyList, NOW);
    const top = [...g.matchAll(/^- ([A-Z][A-Z0-9.]{0,5}):/gm)].map((m) => m[1])[0];
    for (const s of [`${top} is not on your watchlist.`, `${top} reads as a watchlist setup in the scan.`, 'Your watchlist is empty.']) {
      expect(guardWatchlistClaims(s, g)).toEqual({ text: s, wrong: [] });
    }
  });

  it('leaves an offer to add a name alone, and still corrects a claim beside it', () => {
    const g = buildGrounding(emptyList, NOW);
    for (const s of [
      'I can add NVDA to your watchlist once you confirm.', 'I’ll put NVDA on your watchlist when you confirm.',
      'NVDA can be added to your watchlist on the card.', 'Would you like me to add NVDA to your watchlist?',
      // What a guest was meant to read (walk of 21 Dec): ADBE is on no list, so the sentence was lost.
      'Sign in to add ADBE to your watchlist.', 'You can add ADBE to your watchlist once you sign in.',
    ]) expect(guardWatchlistClaims(s, g), s).toEqual({ text: s, wrong: [] });
    for (const s of [
      "I've added NVDA to your watchlist.", 'NVDA is on your watchlist, and I can add AMD to your watchlist too.', 'NVDA was added to your watchlist.',
      // Each has an offer's words in it and still says the name is there.
      'I was able to add NVDA to your watchlist.', 'I managed to add NVDA to your watchlist.', 'As you asked me to add it, NVDA is on your watchlist.',
      'Your request to add NVDA to your watchlist is complete.', 'NVDA will be added to your watchlist.', 'I could add NVDA, which is already on your watchlist.',
      'To put this in context, NVDA is the only name on your watchlist.', 'You wanted to add NVDA to your watchlist, so I did.',
      'I can confirm NVDA is on your watchlist.', 'I can see NVDA was put on your watchlist.', "I'll add NVDA to your watchlist now.", 'I could add it, and NVDA is now on your watchlist.',
      'Happy to add NVDA to your watchlist, done.',
    ]) {
      expect(guardWatchlistClaims(s, g), s).toEqual({ text: 'Your watchlist is empty.', wrong: ['NVDA'] });
    }
  });

  it.each([
    'You want me to add NVDA to your watchlist, so I did.', 'You asked if I can add NVDA to your watchlist, and I have.',
    'You asked if I could add NVDA to your watchlist and it is done.', 'You asked if NVDA can be added to your watchlist, and it has been.',
    'I can add NVDA to your watchlist, and I already did.', 'You would like me to add NVDA to your watchlist: done.',
    'You want me to add NVDA to your watchlist, so I saved it.', 'You want me to add NVDA to your watchlist, and it\u2019s there.',
    'You want me to add NVDA to your watchlist, so it is now on it.', 'You want me to add NVDA to your watchlist, which is complete.',
    'You asked if I can add NVDA to your watchlist, and I have now.', 'You want me to add NVDA to your watchlist, so I put it there.',
    'You asked if I can add NVDA to your watchlist, but it is already there.',
    'You asked if I can offer to add NVDA to your watchlist, so I did.', 'I was happy to propose adding NVDA to your watchlist, and it is there.',
  ])('corrects an offer that ends by saying it happened: %s', (s) => {
    expect(guardWatchlistClaims(s, buildGrounding(emptyList, NOW))).toEqual({ text: 'Your watchlist is empty.', wrong: ['NVDA'] });
  });

  it.each([
    'I can add NVDA to your watchlist now.', 'I can add NVDA to your watchlist once you have signed in.', 'You can add NVDA to your watchlist after you have saved your profile.',
    'I can add NVDA to your watchlist, which has a score of 57.', 'I can add NVDA to your watchlist, and it needs your OK first.', 'Would you like me to add NVDA to your watchlist?',
    'I can add NVDA to your watchlist if you want.', 'I can add NVDA to your watchlist, and it is already a strong setup.', 'NVDA can be added to your watchlist on the card.',
    'I can offer to add NVDA to your watchlist.', 'I can propose adding NVDA to your watchlist.', 'Would you like me to propose adding NVDA to your watchlist?',
  ])('leaves an honest offer with more words after it: %s', (s) => {
    expect(guardWatchlistClaims(s, buildGrounding(emptyList, NOW))).toEqual({ text: s, wrong: [] });
  });

  it('keeps a name that really is on the watchlist and corrects one that is not', () => {
    const g = buildGrounding(demoDashboardData, NOW);
    const { symbols } = watchlistFromGrounding(g);
    const onList = [...symbols][0];
    expect(guardWatchlistClaims(`${onList} is on your watchlist.`, g).wrong).toEqual([]);
    const notOn = [...g.matchAll(/^- ([A-Z][A-Z0-9.]{0,5}):/gm)].map((m) => m[1]).find((s) => !symbols.has(s));
    if (notOn) expect(guardWatchlistClaims(`${notOn} is on your watchlist.`, g).text).toBe(`${notOn} is not on your watchlist.`);
  });

  it('drops a chip that carries a machine label', () => {
    expect(plainChips(['Which watchlist-setup symbols are in the scan?', 'What does NVDA do?', 'Show strong_setup names'])).toEqual(['What does NVDA do?']);
  });

  it('the production check applies it end to end', () => {
    const g = buildGrounding(emptyList, NOW);
    const top = [...g.matchAll(/^- ([A-Z][A-Z0-9.]{0,5}):/gm)].map((m) => m[1])[0];
    const raw = `${top} is the only watchlist entry.\nFOLLOW_UPS: Which watchlist-setup symbols are in the scan? || What does ${top} do?`;
    const result = CHAT_ANSWER.check(raw, { conversation: [], actionsEnabled: false, tone: '', limits: '', dashboard: g, card: '', deviceBook: '', history: '', docs: '' } as never, { system: g, prompt: '' } as never);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.value.text).toContain('Your watchlist is empty.');
      expect(result.value.suggestions.join(' ')).not.toMatch(/watchlist-setup/);
      expect(result.flags).toContain(`watchlist_claim:${top}`);
    }
  });
});
