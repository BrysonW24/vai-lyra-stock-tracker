import { describe, expect, it } from 'vitest';
import { alertReply, alertRequest, type AlertReader } from '@/lib/ai/alert-request';

const read = (question: string) => {
  const found = alertRequest(question);
  return found && [found.said, found.side, found.level, found.currency];
};

describe('a price alert in plain words is read by code', () => {
  it.each([
    ['Tell me if CBA drops below $150', ['CBA', 'below', 150, null]],
    ['tell me when nvidia hits 200', ['nvidia', null, 200, null]],
    ['Hey Lyra, can you let me know when NVDA goes above US$1,250.50 please?', ['NVDA', 'above', 1250.5, 'USD']],
    ['Alert me if AMD falls to 90', ['AMD', 'below', 90, null]],
    ["Notify me as soon as Micron's share price climbs past $120", ['Micron', 'above', 120, null]],
    ['Alert me if NVDA is under 150', ['NVDA', 'below', 150, null]],
    ['Tell me when NVDA is under 150', ['NVDA', 'below', 150, null]],
    ['Let me know if BHP.AX drops under 40 AUD', ['BHP.AX', 'below', 40, 'AUD']],
    ['Set an alert on NVDA below $150', ['NVDA', 'below', 150, null]],
    ['Set a price alert for AMD at 90.5', ['AMD', null, 90.5, null]],
    ['Alert me on NVDA when it drops below $150', ['NVDA', 'below', 150, null]],
    ['Tell me if BRK.B goes back up to 500 dollars', ['BRK.B', null, 500, null]],
  ])('%s', (question, wanted) => {
    expect(read(question)).toEqual(wanted);
  });

  it.each([
    'Tell me if NVDA is above $150',
    'Tell me if NVDA drops 5%',
    'Tell me if NVDA drops below 5%',
    'Tell me about NVDA',
    "Don't tell me if NVDA drops below $150",
    'Should I sell if NVDA drops below $150?',
    'Tell me if NVDA drops below $150 and what to do then',
    'Tell me if NVDA drops below $0',
    'Tell me if the score goes above 80 for NVDA',
    'What happens if NVDA drops below $150?',
    'Alert me on NVDA',
    'Did NVDA drop below $150?',
  ])('leaves "%s" alone', (question) => {
    expect(alertRequest(question)).toBeNull();
  });
});

const reader = (over: Partial<AlertReader> = {}): AlertReader => ({
  guest: false,
  solo: false,
  names: [{ symbol: 'NVDA', name: 'NVIDIA' }, { symbol: 'AMD', name: 'Advanced Micro Devices' }, { symbol: 'CBA.AX', name: 'Commonwealth Bank' }, { symbol: 'GOOG', name: 'Alphabet (Class C)' }, { symbol: 'GOOGL', name: 'Alphabet (Class A)' }],
  scanned: new Map([['NVDA', 172.3], ['AMD', 95], ['GOOG', 180], ['GOOGL', 181]]),
  watching: [{ id: 'w1', symbol: 'AMD', targetBuyZone: 80 }],
  ...over,
});
const say = (question: string, over?: Partial<AlertReader>) => alertReply(alertRequest(question)!, reader(over));

describe('what Lyra offers for it', () => {
  it('offers the level on a card, with the last price and what else it does', () => {
    const reply = say('Tell me if NVDA drops below $150');
    expect(reply.offer).toEqual({ type: 'set_level', symbol: 'NVDA', level: 150 });
    expect(reply.text).toBe([
      'I can set a price alert on NVDA at US$150.00.',
      'Lyra checks each hourly close and tells you when one crosses it, up or down.',
      'It was US$172.30 at the last check.',
      'This also adds NVDA to your watchlist, with its usual move alerts.',
      'Confirm below and it is done - you can undo it.',
    ].join('\n'));
  });

  it('changes a watched name in place, and says which level it replaces', () => {
    const reply = say('Alert me when AMD falls to 90');
    expect(reply.offer).toEqual({ type: 'set_level', symbol: 'AMD', level: 90, watch: { id: 'w1', level: 80 } });
    expect(reply.text).toContain('It replaces the US$80.00 level you set.');
    expect(reply.text).not.toContain('adds AMD');
  });

  it('says when the price is already past it', () => {
    expect(say('Tell me if NVDA drops below $200').text).toContain('It is already below that, at US$172.30, so you would hear when it next crosses.');
  });

  it.each([
    ['Tell me if CBA drops below $150', undefined, 'Lyra does not scan CBA.AX yet'],
    ['Tell me if Alphabet drops below $150', undefined, 'I could not tell which share you mean by "Alphabet".'],
    ['Tell me if ZZZZ drops below $150', undefined, 'I could not tell which share you mean by "ZZZZ".'],
    ['Tell me if it drops below $150', undefined, 'I could not tell which share you mean by "it".'],
    ['Tell me if NVDA drops below A$150', undefined, 'NVDA does not trade in AUD.'],
    ['Tell me if NVDA drops below $150', { guest: true }, 'Sign in to set a price alert.'],
    ['Tell me if NVDA drops below $150', { solo: true }, 'Lyra cannot send alerts without an account.'],
    ['Tell me if NVDA drops below $150', { scanned: null }, 'Lyra could not read your account just now.'],
    ['Tell me if AMD drops below $70', { watching: [{ id: 'w1', symbol: 'AMD', targetBuyZone: 80, levelNote: 'converted' }] }, 'Your AMD level needs a look on your watchlist first.'],
  ])('%s: sets nothing, and says so (%#)', (question, over, words) => {
    const reply = say(question, over as Partial<AlertReader> | undefined);
    expect(reply.offer).toBeNull();
    expect(reply.text).toContain(words);
    expect(reply.text.endsWith('Nothing was set.')).toBe(true);
  });

  it('offers no card for a level that is already set', () => {
    const reply = say('Tell me if AMD drops below $80');
    expect(reply).toMatchObject({ offer: null, text: 'Your AMD alert is already set at US$80.00.' });
  });
});
