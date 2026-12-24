/** A public post never carries a link, an email address, a money amount or a ticker the reader holds or watches. */
import { describe, expect, it } from 'vitest';
import { MARK, takenOutLine, withoutPersonal } from '@/lib/feedback/personal';

const OWN = ['NVDA', 'CBA.AX', 'COST', 'F', 'AI', 'ASX.AX', 'BTC-USD', 'GOOGL', 'BRK.B'];
const out = (words: string, tickers: string[] = []) => withoutPersonal(words, tickers).words;
const L = MARK.link;
const E = MARK.email;
const A = MARK.amount;
const T = MARK.ticker;

describe('what has a shape is taken out of every post', () => {
  it.each([
    ['a web address', 'See https://example.com/a?b=1 for it', `See ${L} for it`],
    ['one with no scheme', 'It is on www.example.com today', `It is on ${L} today`],
    ['a Telegram link', 'Find me on t.me/someone', `Find me on ${L}`],
    ['any other scheme', 'Open tg://resolve?domain=x or ftp://files.example.org/x', `Open ${L} or ${L}`],
    ['one in brackets, which keep their place', 'It broke (https://example.com/a).', `It broke (${L}).`],
    ['one at the end of a sentence, which keeps its full stop', 'Look at https://example.com. Then stop.', `Look at ${L}. Then stop.`],
  ])('a link: %s', (_what, typed, shown) => {
    expect(out(typed)).toBe(shown);
  });

  it.each([
    ['Write to me at jo.smith+lyra@mail.example.com please', `Write to me at ${E} please`],
    ['mailto:me@x.io', `mailto:${E}`],
    ['jo@example.com, sam@example.org.', `${E}, ${E}.`],
  ])('an email address: %s', (typed, shown) => {
    expect(out(typed)).toBe(shown);
  });

  it.each([
    ['$5,000', A],
    ['$27.50', A],
    ['A$27.50', A],
    ['US$1.2m', A],
    ['AU$900', A],
    ['€40', A],
    ['£70.00', A],
    ['AUD 500', A],
    ['usd 1,250.75', A],
    ['500 AUD', A],
    ['40 dollars', A],
    ['20 bucks', A],
    ['5k', A],
    ['3 grand', A],
    ['2 million dollars', A],
    ['200 shares', A],
    ['12.5 units', A],
    ['$5k', A],
    ['-$46', `-${A}`],
    ['$5-10k', `${A}-${A}`],
  ])('a money amount, or how much is held: %s', (typed, shown) => {
    expect(out(`I have ${typed} in it`)).toBe(`I have ${shown} in it`);
  });

  it('keeps the full stop or comma after an amount, so the sentence still reads', () => {
    expect(out('I put in $5,000. Then it fell.')).toBe(`I put in ${A}. Then it fell.`);
    expect(out('I put in $5,000, then 5k, then $20.')).toBe(`I put in ${A}, then ${A}, then ${A}.`);
  });

  it.each([
    'RSI 46.7 and a score of 47',
    'It fell 20% in a week',
    'I tapped 1M, then 1Y',
    'On v0.736.4, 2026-12-24 at 12:38pm',
    'It runs at 8pm Sydney for 100 names',
    'Step 3 of 4, row 12, 5 minutes later',
    'The alert was set at 150',
    'An ordinary sentence. With two parts!',
  ])('leaves a number that is not money alone: %s', (typed) => {
    expect(withoutPersonal(typed)).toEqual({ words: typed, takenOut: { link: 0, email: 0, amount: 0, ticker: 0 } });
  });
});

describe("the reader's own tickers", () => {
  it.each([
    ['in capitals', 'NVDA is wrong', `${T} is wrong`],
    ['in lower case or with one capital', 'my nvda row, and Nvda again', `my ${T} row, and ${T} again`],
    ['in capitals when it is also a word', 'COST is wrong', `${T} is wrong`],
    ['with a dollar sign, however it is typed', 'I like $nvda and $NVDA', `I like ${T} and ${T}`],
    ['at the end of a sentence', 'It is NVDA. Really.', `It is ${T}. Really.`],
    ['in a page address', 'The /tickers/NVDA page', `The /tickers/${T} page`],
    ['joined to another word', 'An NVDA-related row', `An ${T}-related row`],
    ['with its exchange, in any case', 'CBA.AX and cba.ax', `${T} and ${T}`],
    ['without its exchange', 'CBA fell, cba too', `${T} fell, ${T} too`],
    ['everyday initials, with a dollar sign or an exchange', '$AI and ASX.AX', `${T} and ${T}`],
    ['a coin, with and without its pair', 'BTC-USD and BTC', `${T} and ${T}`],
    ['a share class', 'BRK.B is odd', `${T} is odd`],
    ['a long one in any case', 'googl and GOOGL', `${T} and ${T}`],
    ['a single letter, only with the dollar sign', 'A plan for F and $F', `A plan for F and ${T}`],
  ])('are taken out: %s', (_what, typed, shown) => {
    expect(out(typed, OWN)).toBe(shown);
  });

  it.each([
    ['a ticker that is also an everyday word, in lower case', 'the cost basis of it. Cost matters'],
    ['the same for a two-letter one', 'the ai answer was wrong'],
    ['everyday initials in capitals', 'The AI answer about the ASX was wrong'],
    ['a longer word that starts with one', 'NVDAX and XNVDA'],
    ['a ticker nobody listed', 'TSLA and $TSLA'],
  ])('leaves alone %s', (_what, typed) => {
    expect(out(typed, OWN)).toBe(typed);
  });

  it('are left in when no list is given, which is the server', () => {
    expect(out('NVDA and CBA.AX')).toBe('NVDA and CBA.AX');
  });

  it('ignore a list entry that is not a ticker', () => {
    expect(out('The (.*) and the  are fine', ['(.*)', '', '   ', 'a b'])).toBe('The (.*) and the  are fine');
  });

  it('are taken out once inside a link or an address, as the link or the address', () => {
    expect(out('https://example.com/NVDA and nvda@example.com', OWN)).toBe(`${L} and ${E}`);
  });
});

describe('what is taken out is marked and counted', () => {
  it('counts each kind', () => {
    const { takenOut } = withoutPersonal('NVDA at $120, 200 shares, see https://example.com or me@example.com', OWN);
    expect(takenOut).toEqual({ link: 1, email: 1, amount: 2, ticker: 1 });
  });

  it.each([
    [{ link: 0, email: 0, amount: 0, ticker: 0 }, null],
    [{ link: 1, email: 0, amount: 0, ticker: 0 }, 'Lyra took out 1 link.'],
    [{ link: 2, email: 0, amount: 1, ticker: 0 }, 'Lyra took out 2 links and 1 amount.'],
    [{ link: 1, email: 1, amount: 3, ticker: 2 }, 'Lyra took out 1 link, 1 email address, 3 amounts and 2 tickers you hold or watch.'],
    [{ link: 0, email: 2, amount: 0, ticker: 1 }, 'Lyra took out 2 email addresses and 1 ticker you hold or watch.'],
  ])('says what was taken out in one sentence: %#', (takenOut, line) => {
    expect(takenOutLine(takenOut)).toBe(line);
  });

  it('changes nothing on a second pass, with the list or without it', () => {
    const typed = 'NVDA at $120, 200 shares, see https://example.com. Write to me@example.com, LINK and EMAIL too';
    const once = withoutPersonal(typed, [...OWN, 'LINK', 'EMAIL', 'AMOUNT', 'TICKER', 'REMOVED']).words;
    expect(withoutPersonal(once, [...OWN, 'LINK', 'EMAIL', 'AMOUNT', 'TICKER', 'REMOVED']).words).toBe(once);
    expect(withoutPersonal(once).words).toBe(once);
    // A mark the reader typed themselves is left as it is.
    expect(out(`${L} ${E} ${A} ${T}`, OWN)).toBe(`${L} ${E} ${A} ${T}`);
  });
});
