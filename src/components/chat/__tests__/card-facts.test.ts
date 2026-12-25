/** The answer a card holds itself: a row for each fact with its source and date, and one for what could go wrong. */
import { describe, expect, it } from 'vitest';
import { factsAsText, watchFacts } from '@/components/chat/card-facts';

const VOLUME = { short: 'Volume 2x usual', long: 'Volume 2 times its 20-day average' };
const AWARD = { short: 'US Army contract, US$48m so far', long: 'US Army contract, signed 15 Dec, US$48m committed so far', from: 'Award record · 15 Dec' };
const closes = (first: number, last: number) => [{ day: '2026-11-23', close: first }, { day: '2026-12-08', close: null }, { day: '2026-12-23', close: last }];

describe('why a name is one to watch, from what its card shows', () => {
  it('gives each fact its own source and day: a record its own, a price fact the day it was scored on', () => {
    const facts = watchFacts('NWR', [AWARD, VOLUME], '2026-12-23', closes(100, 111))!;
    expect(facts.pulse).toBe('Pulse: NWR scans as a strong setup, with 2 facts on record');
    expect(facts.rows).toEqual([
      { fact: 'US Army contract, US$48m so far', source: 'Award record · 15 Dec' },
      { fact: 'Volume 2 times its 20-day average', source: 'Yahoo Finance daily prices · Wed 23 Dec' },
    ]);
    expect(facts.asks).toEqual(["What is NWR's contract for?", 'What could go wrong with NWR?']);
    expect(facts.open).toEqual({ label: 'Open NWR', href: '/tickers/NWR' });
  });

  it('always says what could go wrong, up, down or flat', () => {
    const risk = (first: number, last: number) => watchFacts('NWR', [VOLUME], '2026-12-23', closes(first, last))!.risk;
    expect(risk(100, 111)).toEqual({ fact: 'Already up 11% in 30 days', source: 'Yahoo Finance daily closes to Wed 23 Dec' });
    expect(risk(100, 95.5).fact).toBe('Down 4.5% in 30 days, and it can keep falling');
    expect(risk(100, 100).fact).toBe('Flat in 30 days, which does not mean there is no risk');
  });

  it('says it was not checked when the closes were not read, never that there is no risk', () => {
    for (const read of [undefined, [], [{ day: '2026-12-23', close: 10 }], [{ day: '2026-12-22', close: null }, { day: '2026-12-23', close: null }]]) {
      expect(watchFacts('NWR', [VOLUME], '2026-12-23', read)!.risk).toEqual({ fact: 'Not checked', source: 'Its past closes were not read' });
    }
  });

  it('names no day it does not know, asks about no contract there is not, and holds no answer with no fact', () => {
    const facts = watchFacts('NWR', [VOLUME], null)!;
    expect(facts.pulse).toContain('with 1 fact on record');
    expect(facts.rows[0]!.source).toBe("Lyra's scan, day not read");
    expect(facts.asks).toEqual(['What could go wrong with NWR?']);
    expect(watchFacts('NWR', [], '2026-12-23')).toBeUndefined();
  });

  it('gives a follow-up question every fact and source the reader was shown', () => {
    expect(factsAsText(watchFacts('NWR', [AWARD], '2026-12-23', closes(100, 111))!)).toBe(
      'Pulse: NWR scans as a strong setup, with 1 fact on record\n- US Army contract, US$48m so far (Award record · 15 Dec)\n- What could go wrong: Already up 11% in 30 days (Yahoo Finance daily closes to Wed 23 Dec)',
    );
  });
});
