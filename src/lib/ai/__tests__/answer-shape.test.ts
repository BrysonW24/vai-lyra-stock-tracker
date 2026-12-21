/**
 * Ask's layout. The first test is the one that matters: laying an answer out never adds, drops or moves a word.
 * The answers are the free models' own, from the made-up-company run of 21 Dec 2026.
 */
import { describe, expect, it } from 'vitest';
import { answerShape } from '@/lib/ai/answer-shape';

const THEME = `Nuclear and uranium are in an accelerating stage driven by data centre power demand.

According to my theme notes, the sector involves:
- Companies: CCJ, OKLO, LEU and LTBR.
- Raw materials: Uranium, Steel and Water.
- Tight points: Enrichment (90/100) is a strategic choke point.

Note that none of the companies mentioned above are on the current scan.`;

const STRONG = `Yes, CNDL is currently identified as a strong setup.

The scan shows CNDL has a score of 78, which is up 5 points. All four factors confirm:
- RSI is 44.6, which is within the 35-50 reset band.
- The MACD is recovering.

These figures were read at 8:10 am on 19 Dec 2026.`;

const MARKET = `At the last read, US markets were down and the ten-year rate was at 4.21%.

- S&P500: -0.42%
- Nasdaq: +0.77%
- 10Y Yield: 4.21%`;

const BLOCK = `Lyra tracks robotics as an early theme. Lyra links robotics to Teradyne, Hesai Group and Symbotic. The raw materials are rare earths, steel and copper. Two tight points stand out. First is rare earth magnets (90/100). Second is actuators (80/100).`;

const NAMES = 'Lyra links several companies to the quantum computing theme, including IonQ, Rigetti Computing, IBM, D-Wave Quantum, Quantum Computing Inc, Coherent Corp, Bruker Corporation, and Linde plc.';

const flat = (text: string) => {
  const { lead, sections, asOf } = answerShape(text);
  return [lead, ...sections.flatMap((s) => [s.heading, ...s.lines, ...s.items.flatMap((x) => [x.label, x.text])]), ...asOf].filter(Boolean).join(' ');
};
const letters = (text: string) => text.replace(/[^A-Za-z0-9.%$+]/g, '');

describe('the words of an answer are never changed by its layout', () => {
  it.each([['a theme', THEME], ['a market read', MARKET], ['one block', BLOCK], ['a long list of names', NAMES], ['one line', 'HLDN has a score of 82.']])('%s', (_what, text) => {
    expect(letters(flat(text))).toBe(letters(text));
  });
  it('only the line that says when the figures were read moves, to the foot', () => {
    expect(answerShape(STRONG).asOf).toEqual(['These figures were read at 8:10 am on 19 Dec 2026.']);
    expect(letters(flat(STRONG))).toBe(letters(STRONG));
    // A line that carries more than the time stays where it was written.
    expect(answerShape('HLDN is a strong setup.\n\nMy analysis is based on public prices, last read at 8:10 am. HLDN reports on Wed 23 Dec.').asOf).toEqual([]);
  });
  it('nothing in, nothing out', () => expect(answerShape(' \n ')).toEqual({ lead: null, sections: [], asOf: [] }));
});

describe('the layout', () => {
  it('gives each subject in a mixed list its own section and emoji', () => {
    const { lead, sections } = answerShape(THEME);
    expect(lead).toBe('Nuclear and uranium are in an accelerating stage driven by data centre power demand.');
    expect(sections.map((s) => [s.emoji, s.heading])).toEqual([
      [null, 'According to my theme notes, the sector involves:'], ['\u{1F3E2}', 'Companies'], ['\u{1F9F1}', 'Raw materials'], ['\u26A0\uFE0F', 'Tight points'], ['\u2139\uFE0F', null],
    ]);
  });
  it('keeps one subject as one list, and does not repeat its emoji', () => {
    const { sections } = answerShape(STRONG);
    expect(sections.map((s) => [s.emoji, s.heading])).toEqual([['\u{1F4CA}', null], [null, 'All four factors confirm:']]);
    expect(sections[1]!.items).toHaveLength(2);
  });
  it('marks a signed percentage green or red, and leaves a level alone', () => {
    expect(answerShape(MARKET).sections[0]!.items).toEqual([
      { label: 'S&P500', text: '-0.42%', mark: '\u{1F534}' }, { label: 'Nasdaq', text: '+0.77%', mark: '\u{1F7E2}' }, { label: '10Y Yield', text: '4.21%', mark: null },
    ]);
  });
  it('gives a dot only to a price, so a rise in unemployment is never marked green', () => {
    const { sections } = answerShape('Prices rose.\n- HLDN: +3.1%\n- Gold: -1.1%\n- VIX: -4.2%\n- Unemployment: +0.2%\n- Debt: +6%\n- Short interest: +3%');
    expect(sections.flatMap((s) => s.items.map((i) => [i.label, i.mark]))).toEqual([
      ['HLDN', '\u{1F7E2}'], ['Gold', '\u{1F534}'], ['VIX', null], ['Unemployment', null], ['Debt', null], ['Short interest', null],
    ]);
  });
  it('breaks one long block where the subject changes, a sentence to a line', () => {
    expect(answerShape(BLOCK).sections.map((s) => [s.emoji, s.lines.length])).toEqual([['\u{1F3E2}', 1], ['\u{1F9F1}', 1], ['\u26A0\uFE0F', 3]]);
  });
  it('puts a long run of names on its own line under a short lead', () => {
    const { lead, sections } = answerShape(NAMES);
    expect(lead).toBe('Lyra links several companies to the quantum computing theme, including:');
    expect(sections[0]!.lines[0]).toMatch(/^IonQ, .* and Linde plc\.$/);
  });
  it('leaves a short answer plain', () => {
    const { lead, sections } = answerShape("I don't have the price of copper. The scan covers eight names.");
    expect(lead).toBe("I don't have the price of copper.");
    expect(sections).toEqual([{ emoji: null, heading: null, lines: ['The scan covers eight names.'], items: [] }]);
  });
  it('does not end a sentence inside a name or a number', () => {
    expect(answerShape('Quantum Computing Inc. is one of them. BRK.B rose 1.5% in U.S. Trading.').lead).toBe('Quantum Computing Inc. is one of them.');
    expect(answerShape('It rose. BRK.B rose 1.5% in U.S. Trading.').sections[0]!.lines).toEqual(['BRK.B rose 1.5% in U.S. Trading.']);
  });
  it('shows no stray markdown', () => {
    const { lead, sections } = answerShape('**HLDN** scores `82`.\n\n**What stands out**\n* **RSI:** 46.1\n* MACD is recovering');
    expect(lead).toBe('HLDN scores 82.');
    expect(sections[0]).toMatchObject({ heading: 'What stands out', items: [{ label: 'RSI', text: '46.1' }, { label: null, text: 'MACD is recovering' }] });
  });
  it('uses no pattern an older phone browser cannot read', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/lib/ai/answer-shape.ts', 'utf8')).not.toMatch(/\(\?<[=!]/);
  });
});
