import { describe, expect, it } from 'vitest';
import { addedSymbol, addReply, addRequest } from '@/lib/ai/add-request';
import { explicitlyAsked } from '@/lib/ai/action-offer';

const names = [
  { symbol: 'ADBE', name: 'Adobe Inc.' },
  { symbol: 'NVDA', name: 'NVIDIA' },
  { symbol: 'MU', name: 'Micron Technology' },
  { symbol: 'GOOG', name: 'Alphabet (Class C)' },
  { symbol: 'GOOGL', name: 'Alphabet (Class A)' },
  { symbol: 'NOW', name: 'ServiceNow' },
  { symbol: 'A', name: 'Agilent' },
];
const read = (question: string) => {
  const request = addRequest(question);
  return request && { type: request.type, symbol: addedSymbol(request, names) };
};

describe('a plain request to add a name is read by code', () => {
  it.each([
    ['Add ADBE to my watchlist', 'add_watchlist', 'ADBE'],
    ['add adbe to my watch list please', 'add_watchlist', 'ADBE'],
    ['Hey Lyra, could you put $ADBE on my watchlist?', 'add_watchlist', 'ADBE'],
    ["I'd like to add Adobe to my watchlist", 'add_watchlist', 'ADBE'],
    ['Can I add Micron stock to my watchlist?', 'add_watchlist', 'MU'],
    ['Would you please add ADBE to my watchlist?', 'add_watchlist', 'ADBE'],
    ['ADD ADOBE TO MY WATCHLIST', 'add_watchlist', 'ADBE'],
    ['Add NOW to my watchlist', 'add_watchlist', 'NOW'],
    ['Track NVDA', 'add_watchlist', 'NVDA'],
    ['watch nvidia for me', 'add_watchlist', 'NVDA'],
    ['Add ADBE to my portfolio.', 'add_portfolio', 'ADBE'],
    // Not on a list Lyra has: taken as typed, and the save checks it.
    ['Add BHP.AX to my watchlist', 'add_watchlist', 'BHP.AX'],
    ['Add 7203.T to my watchlist', 'add_watchlist', '7203.T'],
  ])('%s', (question, type, symbol) => {
    expect(read(question)).toEqual({ type, symbol });
  });

  it.each([
    'Should I add ADBE to my watchlist?',
    'Would you add NVDA to my watchlist?',
    'Would you watch NVDA?',
    "Don't add ADBE to my watchlist",
    'Why is ADBE on my watchlist?',
    'Add ADBE to my watchlist and tell me why it fell',
    'What changed on my watchlist?',
    'Add 10 shares of ADBE to my portfolio',
    'Add $500 of ADBE to my portfolio',
    'ADBE',
  ])('leaves "%s" alone', (question) => {
    expect(addRequest(question)).toBeNull();
  });

  it.each(['Add it to my watchlist', 'Add now to my watchlist', 'Add a stock to my watchlist', 'Add Alphabet to my watchlist', 'Add ADBE and NVDA to my watchlist', 'ADD THIS TO MY WATCHLIST', 'Add THIS to my watchlist', 'ADD ZZZZ TO MY WATCHLIST', 'Can I add notes to my watchlist?', 'Can I add ZZZZ to my watchlist?'])('never guesses the name in "%s"', (question) => {
    expect(read(question)).toEqual({ type: 'add_watchlist', symbol: null });
  });

  it.each(['Watch CPI', 'Track the market', 'watch out'])('takes only a known name when no list is named: %s', (question) => {
    expect(read(question)?.symbol ?? null).toBeNull();
  });

  it('never offers what the reader did not ask for by the rule the cards already follow', () => {
    for (const question of ['Add ADBE to my watchlist', 'Track NVDA', 'Add ADBE to my portfolio']) {
      const found = read(question)!;
      expect(explicitlyAsked(question, { type: found.type, symbol: found.symbol! })).toBe(true);
    }
  });

  const answer = (question: string, guest: boolean, watching: string[] = []) => addReply(addRequest(question)!, { guest, names, watching: new Set(watching) });

  it('tells a guest what to do and that nothing was saved, and never offers a card', () => {
    expect(answer('Add ADBE to my watchlist', true)).toEqual({ text: 'Sign in to add ADBE to your watchlist.\nNothing was added.', symbol: 'ADBE', offer: null, link: { href: '/auth/login', label: 'Sign in' } });
    expect(answer('Add ADBE and NVDA to my portfolio', true)?.text).toBe('Sign in to add names to your portfolio.\nNothing was added.');
    expect(answer('Track the market', true)).toBeNull();
    // A question about what can be added gets an answer from the model, unless it names a company.
    expect(answer('Can I add bonds to my portfolio?', true)).toBeNull();
    expect(answer('Can I add ADBE to my watchlist?', true)?.text).toContain('Sign in to add ADBE');
  });

  it('offers a reader the card once, and leaves a portfolio or an unclear name to the model', () => {
    expect(answer('Add ADBE to my watchlist', false)).toMatchObject({ offer: { type: 'add_watchlist', symbol: 'ADBE' } });
    expect(answer('Add ADBE to my watchlist', false, ['ADBE'])).toMatchObject({ text: 'ADBE is already on your watchlist.', offer: null });
    expect(answer('Add ADBE to my portfolio', false)).toBeNull();
    expect(answer('Add it to my watchlist', false)).toBeNull();
  });
});
