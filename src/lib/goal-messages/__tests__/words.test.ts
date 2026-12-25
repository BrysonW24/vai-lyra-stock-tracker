/** A goal message read back from its words. The words are written by the real composer, so a change there is caught here. */
import { describe, expect, it } from 'vitest';
import { composeGoalNote, type GoalNoteInput, type Idea } from '@/lib/circle/goal-note';
import { visibleText } from '@/lib/notifications/telegram-templates';
import { SCORE_FROM_HOURLY } from '@/lib/score-words';
import { dayBefore, readSaid } from '../words';

const close = { source: 'Yahoo Finance', on: '2026-12-23' };
const idea: Idea = {
  symbol: 'HLSX', company: 'Harbourline (Security)', industry: 'Security software',
  price: { ...close, value: 1118.4, change: 1.8 },
  reasons: [
    { kind: 'insiders', people: 3, usd: 2_600_000, since: '2026-12-09', source: 'SEC Form 4', on: '2026-12-21', key: 'a' },
    { kind: 'setup', score: 74, word: 'strong setup', source: 'Lyra', on: '2026-12-23', record: { rose: 123, of: 1_212, days: 20, worst: -21, mark: 'not_passed', source: 'Track Record', on: '2026-12-23' } },
  ],
  risks: [{ kind: 'run', pct: 11, days: 30, ...close }],
};
const input: GoalNoteInput = {
  date: '2026-12-24', invited: false, past: [], shown: [], ideas: [idea],
  goal: { state: 'set', kind: 'amount', target: 90_000, currency: 'AUD', by: '2030-06-30', standing: { ...close, status: 'ahead', difference: 2_300, dayChange: 600 } },
  own: [{ symbol: 'QLGT', company: 'Quillgate', industry: 'Security software', held: true }],
};
const sent = (change: Partial<GoalNoteInput> = {}, lead = '') => `${lead}${visibleText(composeGoalNote({ ...input, ...change }, 'https://lyra.test', () => '/paper-bot')!.text)}`;
const withIdea = (change: Partial<Idea>) => sent({ ideas: [{ ...idea, reasons: idea.reasons.map((r) => (r.kind === 'setup' && r.record ? { ...r, record: { ...r.record, mark: 'too_early' as const } } : r)), ...change }] });
const read = (body: string, symbol: string | null = 'HLSX', day = '2026-12-24') => readSaid(body, symbol, day);

describe('a goal message read back', () => {
  it('gives every figure the message gave, and no other', () => {
    expect(read(withIdea({}))).toEqual({
      kind: 'idea',
      idea: {
        symbol: 'HLSX', company: 'Harbourline (Security)', price: 'US$1,118.40', move: 1.8, priceSource: 'Yahoo Finance', closeOn: '2026-12-23',
        tie: { company: 'Quillgate', how: 'held' },
        setups: { rose: 123, of: 1_212, days: 20, limit: 'Not yet shown to beat simply holding', source: 'Track Record', on: '23 Dec' },
        worst: 21,
        insiders: { people: 3, bought: 'US$2.6M', since: '9 Dec', source: 'SEC Form 4' },
        run: { pct: 11, days: 30, source: 'Yahoo Finance', on: '2026-12-23' },
        why: [],
        wrong: [{ text: 'The worst of those 1,212 fell 21%', source: 'Track Record', on: '23 Dec' }],
        notes: [],
      },
    });
  });

  it('keeps the line under a failed test, a fall as a fall, and a risk with no picture', () => {
    const said = read(sent({ ideas: [{ ...idea, salesUnknown: true, price: { ...close, value: 9.5, change: -0.8 }, risks: [{ kind: 'run', pct: -8.4, days: 30, ...close }] }] }));
    if (said.kind !== 'idea') throw new Error('no company');
    expect(said.idea).toMatchObject({ move: -0.8, run: { pct: -8.4, days: 30, on: '2026-12-23' }, setups: { limit: 'The score has not passed its market test' } });
    expect(said.idea.wrong.map((line) => line.text)).toEqual(['The worst of those 1,212 fell 21%', 'Lyra could not check its latest sales']);
  });

  it('finds the close when each figure names its own, and after a first line', () => {
    const body = withIdea({ price: { source: 'Yahoo Finance', on: '2026-12-22', value: 118.4, change: 1.8 } });
    expect(body).toContain('(Yahoo Finance, 22 Dec close)');
    expect(read(`This is your first goal message.\n\n${body}`)).toMatchObject({ kind: 'idea', idea: { price: 'US$118.40', move: 1.8, closeOn: '2026-12-22', run: { on: '2026-12-23' } } });
  });

  it('reads a price with a space in it whole, with its move and its close', () => {
    const figures = (body: string, symbol: string) => {
      const said = read(body, symbol);
      return said.kind === 'idea' ? [said.idea.price, said.idea.move, said.idea.closeOn] : null;
    };
    // A share whose currency is not on file is said so, in brackets of its own.
    const unnamed = (price: Idea['price']) => sent({ ideas: [{ ...idea, symbol: 'ABBN.SW', price }] });
    expect(figures(unnamed({ ...close, value: 118.4, change: 1.8 }), 'ABBN.SW')).toEqual(['118.40 (currency not known)', 1.8, '2026-12-23']);
    expect(figures(unnamed({ source: 'Yahoo Finance', on: '2026-12-22', value: 1118.4, change: -0.8 }), 'ABBN.SW')).toEqual(['1,118.40 (currency not known)', -0.8, '2026-12-22']);
    expect(figures(unnamed({ ...close, value: 118.4, change: null }), 'ABBN.SW')).toEqual(['118.40 (currency not known)', null, '2026-12-23']);
    // One written by its code has a space that does not break.
    const francs = withIdea({}).replace('US$1,118.40', 'CHF\u00a01,118.40');
    expect(figures(francs, 'HLSX')).toEqual(['CHF\u00a01,118.40', 1.8, '2026-12-23']);
  });

  it('gives no close for a company the message gave no price for, and keeps the day of its run', () => {
    const said = read(withIdea({ price: null }));
    if (said.kind !== 'idea') throw new Error('no company');
    expect(said.idea).toMatchObject({ company: 'Harbourline (Security)', price: null, move: null, priceSource: null, closeOn: null });
    expect(said.idea.run).toEqual({ pct: 11, days: 30, source: 'Yahoo Finance', on: '2026-12-23' });
  });

  it('keeps what the message says of its score, wherever it gives one', () => {
    const scored = read(withIdea({ reasons: [idea.reasons[0]!, { kind: 'setup', score: 78, word: 'strong setup', source: 'Lyra', on: '2026-12-23' }] }));
    if (scored.kind !== 'idea') throw new Error('no company');
    expect(scored.idea.why.map((line) => line.text)).toEqual(['Lyra score 78 of 100, a strong setup']);
    expect(scored.idea.notes).toEqual(SCORE_FROM_HOURLY.split('\n'));
  });

  it('leaves out what was sent above the message, on a day with no company too', () => {
    const lead = 'New: one message a day about the goal you set.\nThe button below stops it.\n\n';
    for (const change of [{ ideas: [] }, { ideas: null }, { date: '2026-12-26' }]) {
      const alone = read(sent(change), null, change.date);
      expect('lines' in alone && alone.lines[0]).toContain('ahead of your path');
      expect(read(sent(change, lead), null, change.date)).toEqual(alone);
    }
  });

  it('shows a day with no company in its own words, and a day Lyra could not look as that', () => {
    const quiet = read(sent({ ideas: [] }), null);
    expect(quiet.kind).toBe('words');
    expect('lines' in quiet && quiet.lines).toContain('Nothing new worth a look today.');
    expect(read(sent({ ideas: null }), null).kind).toBe('unread');
  });

  it('shows words it cannot follow as they were sent, and never half a company', () => {
    expect(read('🧭 Lyra goal · Thu 24 Dec\nA new kind of message about Harbourline.')).toEqual({ kind: 'words', lines: ['A new kind of message about Harbourline.'] });
  });

  it('puts a day in the year it was, over the new year', () => {
    expect([dayBefore('30 Dec', '2027-01-04'), dayBefore('4 Jan', '2027-01-04'), dayBefore('soon', '2027-01-04')]).toEqual(['2026-12-30', '2027-01-04', null]);
  });
});
