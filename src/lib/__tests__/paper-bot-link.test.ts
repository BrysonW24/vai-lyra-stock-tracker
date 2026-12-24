import { describe, expect, it } from 'vitest';
import { PAPER_BOT_MAX_SHARES, paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';

/** What the page would read from an address, the way Next hands it over. */
const read = (href: string) => {
  const query = new URL(href, 'https://lyra.test').searchParams;
  const params: Record<string, string | string[]> = {};
  for (const key of new Set(query.keys())) {
    const values = query.getAll(key);
    params[key] = values.length > 1 ? values : values[0];
  }
  return readPaperBotStart(params);
};

describe('the link that opens the Paper Bot on a name', () => {
  it('carries the company and the shares, and the page reads back the same two', () => {
    expect(paperBotHref('AMD', 15)).toBe('/paper-bot?symbol=AMD&quantity=15');
    expect(read(paperBotHref('AMD', 15))).toEqual({ symbol: 'AMD', quantity: 15 });
  });

  it('keeps a name with a dot or a dash whole through the address', () => {
    for (const symbol of ['BRK.B', 'CBA.AX', 'BF-B', '3IN.L']) expect(read(paperBotHref(symbol, 3))).toEqual({ symbol, quantity: 3 });
  });

  it('reads a name typed in small letters or with spaces round it', () => {
    expect(read('/paper-bot?symbol=%20amd%20&quantity=%205%20')).toEqual({ symbol: 'AMD', quantity: 5 });
  });

  it('opens a good name with 10 shares when the number is missing or not usable', () => {
    for (const quantity of ['', '0', '-5', '2.5', '1e3', 'ten', String(PAPER_BOT_MAX_SHARES + 1), '9999999999']) {
      expect(read(`/paper-bot?symbol=AMD&quantity=${quantity}`), quantity).toEqual({ symbol: 'AMD', quantity: 10 });
    }
    expect(read('/paper-bot?symbol=AMD')).toEqual({ symbol: 'AMD', quantity: 10 });
    expect(read('/paper-bot?symbol=AMD&quantity=4&quantity=9')).toEqual({ symbol: 'AMD', quantity: 10 });
    expect(paperBotHref('AMD')).toBe('/paper-bot?symbol=AMD');
    expect(paperBotHref('AMD', 2.5)).toBe('/paper-bot?symbol=AMD');
  });

  it('takes the most shares allowed and no more', () => {
    expect(read(`/paper-bot?symbol=AMD&quantity=${PAPER_BOT_MAX_SHARES}`)).toEqual({ symbol: 'AMD', quantity: PAPER_BOT_MAX_SHARES });
  });

  it('opens the page as it always has when the address names no company', () => {
    for (const address of [
      '/paper-bot',
      '/paper-bot?quantity=15',
      '/paper-bot?symbol=',
      '/paper-bot?symbol=%3Cscript%3Ealert(1)%3C%2Fscript%3E&quantity=15',
      '/paper-bot?symbol=AMD%20OR%201%3D1',
      '/paper-bot?symbol=ABCDEFGHIJKLM',
      '/paper-bot?symbol=.AMD',
      '/paper-bot?symbol=AMD&symbol=NVDA',
    ]) expect(read(address), address).toBeNull();
    expect(readPaperBotStart(null)).toBeNull();
    expect(paperBotHref('<script>', 15)).toBe('/paper-bot');
  });
});
