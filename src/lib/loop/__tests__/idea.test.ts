/** Today's idea as the Test an idea page shows it: what the evening message's rule chose, in a card's few words. */
import { describe, expect, it } from 'vitest';
import type { Idea, Pick, SetupRecord } from '@/lib/circle/goal-note';
import { LIMIT_WORDS, SALES_NOT_CHECKED, loopIdea, tagOf, todaysIdea } from '@/lib/loop/idea';

const dated = { source: 'Yahoo Finance', on: '2026-12-22' };
const record = (over: Partial<SetupRecord> = {}): SetupRecord => ({ source: 'Track Record', on: '2026-12-22', rose: 6, of: 9, days: 20, worst: -18, moves: [-18, -7.5, -2.1, 1.4, 3.2, 5.6, 8.9, 12.4, 20], cost: 0.3, mark: 'too_early', ...over });
const idea: Idea = { symbol: 'HLDN', company: ' Holden Power ', industry: 'Power', price: { ...dated, value: 118.4, change: 1.8 }, reasons: [], risks: [] };
const pick = (over: Partial<Pick> = {}): Pick => ({
  symbol: 'HLDN',
  practice: '/paper-bot',
  idea,
  peer: undefined,
  why: [
    { text: 'Three insiders bought.', from: { source: 'SEC', on: '2026-12-18', kind: 'insiders', people: 3, usd: 2_600_000, since: '2026-12-01' } as Pick['why'][number]['from'] },
    { text: 'Setups like this.', from: record() },
  ],
  wrong: [
    { text: 'It has run.', from: { ...dated, kind: 'run', pct: 11, days: 30 } as Pick['wrong'][number]['from'] },
    { text: 'Results soon.', from: { source: 'Calendar', on: '2026-12-22', kind: 'results', due: '2027-01-20' } as Pick['wrong'][number]['from'] },
  ],
  salesUnknown: false,
  ...over,
});

describe('the idea card', () => {
  it('keeps all nine past setups, worst to best, with the count they add up to', () => {
    const shown = loopIdea(pick());
    expect(shown.record).toEqual({ rose: 6, of: 9, days: 20, moves: [-18, -7.5, -2.1, 1.4, 3.2, 5.6, 8.9, 12.4, 20], mark: 'too_early' });
    expect(shown.record?.moves?.filter((move) => move > 0)).toHaveLength(6);
  });

  it('draws no picture when the moves were not kept, or do not match the count', () => {
    const none = (from: SetupRecord) => loopIdea(pick({ why: [{ text: 'Setups like this.', from }] })).record;
    expect(none(record({ moves: undefined }))).toMatchObject({ rose: 6, of: 9, moves: null });
    expect(none(record({ moves: [-18, 4] }))).toMatchObject({ rose: 6, of: 9, moves: null });
    // Nine moves, but seven above the cost where the count says six rose.
    expect(none(record({ moves: [-18, -7.5, 0.9, 1.4, 3.2, 5.6, 8.9, 12.4, 20] }))).toMatchObject({ rose: 6, of: 9, moves: null });
    // A rise smaller than the cost of a round trip is not one that rose.
    expect(none(record({ moves: [-18, -7.5, 0.2, 1.4, 3.2, 5.6, 8.9, 12.4, 20] }))?.moves).toHaveLength(9);
    expect(none(record({ cost: undefined }))).toMatchObject({ rose: 6, of: 9, moves: null });
  });

  it('tags the reasons and the risks in a few words, and leaves the results date out', () => {
    const shown = loopIdea(pick());
    expect(shown.reasons).toEqual(['3 insiders bought US$2.6M']);
    expect(shown.risks).toEqual(['Up 11% in 30 days']);
  });

  it('says so when the latest sales could not be checked, as the message does', () => {
    expect(loopIdea(pick()).cautions).toEqual([]);
    expect(loopIdea(pick({ salesUnknown: true })).cautions).toEqual([SALES_NOT_CHECKED]);
  });

  it('shows no company whose only risk is one the card leaves out, so a reason never stands alone', () => {
    const resultsOnly = pick({ wrong: pick().wrong.slice(1) });
    expect(todaysIdea(resultsOnly)).toEqual({ state: 'none' });
    expect(todaysIdea({ ...resultsOnly, salesUnknown: true })).toEqual({ state: 'none' });
    expect(todaysIdea(null)).toEqual({ state: 'none' });
    expect(todaysIdea(pick())).toMatchObject({ state: 'idea', idea: { symbol: 'HLDN', risks: ['Up 11% in 30 days'] } });
  });

  it('gives the company, its price in its own currency, and where the price is from', () => {
    const shown = loopIdea(pick());
    expect(shown).toMatchObject({ symbol: 'HLDN', company: 'Holden Power', price: { value: 118.4, change: 1.8, currency: 'USD' }, priced: dated });
  });

  it('says a missing price is missing', () => {
    const shown = loopIdea(pick({ idea: { ...idea, price: null } }));
    expect(shown.price).toBeNull();
    expect(shown.priced).toBeNull();
  });

  it('has no record when the idea rests on no tested setup', () => {
    expect(loopIdea(pick({ why: pick().why.slice(0, 1) })).record).toBeNull();
  });

  it('words one insider, a fall and a sales move plainly', () => {
    expect(tagOf({ ...dated, kind: 'insiders', people: 1, usd: 480_000, since: '2026-12-01' } as never)).toBe('1 insider bought US$480,000');
    expect(tagOf({ ...dated, kind: 'run', pct: -7.25, days: 30 } as never)).toBe('Down 7.3% in 30 days');
    expect(tagOf({ ...dated, kind: 'revenue', pct: -12, quarterTo: '2026-09-30' } as never)).toBe('Sales down 12% on a year before');
    expect(tagOf(dated)).toBeNull();
  });

  it('never words the limit of the evidence as an instruction', () => {
    for (const words of Object.values(LIMIT_WORDS)) expect(words).not.toMatch(/\b(buy|sell|should|must)\b/i);
  });
});

describe('where each figure on the idea card comes from', () => {
  it('names the source and day of the price, the past setups and every tag, in the order they are shown', () => {
    expect(loopIdea(pick()).sources).toEqual([
      { about: 'Price', source: 'Yahoo Finance', on: '2026-12-22', close: true },
      { about: 'Setups like this', source: "Lyra's Track Record", on: '2026-12-22' },
      { about: 'Insiders', source: 'SEC', on: '2026-12-18' },
      { about: 'Price move', source: 'Yahoo Finance', on: '2026-12-22', close: true },
    ]);
  });

  it('gives the sales figure its own source and filing day, never the price\'s', () => {
    const sales = { source: 'SEC filings', on: '2026-11-04', kind: 'revenue', pct: 22, quarterTo: '2026-09-30' } as Pick['why'][number]['from'];
    const shown = loopIdea(pick({ why: [{ text: 'Sales grew.', from: sales }] }));
    expect(shown.reasons).toEqual(['Sales up 22% on a year before']);
    expect(shown.sources).toContainEqual({ about: 'Sales', source: 'SEC filings', on: '2026-11-04' });
  });

  it('shows no figure whose source or day is missing', () => {
    const unsourced = { source: '', on: '2026-12-18', kind: 'insiders', people: 3, usd: 2_600_000 } as Pick['why'][number]['from'];
    const undated = { source: 'Yahoo Finance', on: '', kind: 'run', pct: 11, days: 30 } as Pick['wrong'][number]['from'];
    const shown = loopIdea(pick({ why: [{ text: 'Three insiders bought.', from: unsourced }, { text: 'Setups like this.', from: record({ on: '' }) }], wrong: [{ text: 'It has run.', from: undated }] }));
    expect(shown.reasons).toEqual([]);
    expect(shown.risks).toEqual([]);
    expect(shown.record).toBeNull();
    expect(shown.sources).toEqual([{ about: 'Price', source: 'Yahoo Finance', on: '2026-12-22', close: true }]);
    // With no risk it can show, the company is not shown at all.
    expect(todaysIdea(pick({ wrong: [{ text: 'It has run.', from: undated }] }))).toEqual({ state: 'none' });
  });

  it('carries the cost a past setup had to beat, so "after costs" can say how much', () => {
    expect(loopIdea(pick()).cost).toBe(0.3);
    expect(loopIdea(pick({ why: pick().why.slice(0, 1) })).cost).toBeNull();
  });
});
