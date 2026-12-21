/**
 * Ask's layout. The first test is the one that matters: laying an answer out never adds, drops or changes its words.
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

const REFUSAL = `I cannot tell you which name to favour, as I do not provide financial advice.

I can show you which names have the strongest technical setups:
- HLDN: score 82, RSI 46.1
- CNDL: score 78, RSI 44.6`;

const MIXED = `CNDL has ties to data centres.

- A 10-Q filed on 5 November 2026 says data centre customers were 37% of sales.
- A headline from 17 December 2026 says Northbank Cloud is lifting its budget by $9 billion.`;

/** The answer's own words as laid out: a label the layout added is left out. */
const flat = (text: string) => {
  const { lead, parts, asOf } = answerShape(text);
  return [lead, ...parts.flatMap((p) => [p.added ? null : p.label, ...p.lines, ...p.items.flatMap((x) => [x.label, x.text])]), ...asOf].filter(Boolean).join(' ');
};
const letters = (text: string) => text.replace(/[^A-Za-z0-9.%$+]/g, '');
const labels = (text: string) => answerShape(text).parts.map((p) => [p.emoji, p.label]);

describe('the words of an answer are never changed by its layout', () => {
  it.each([['a theme', THEME], ['a market read', MARKET], ['one block', BLOCK], ['a long list of names', NAMES], ['a refusal', REFUSAL], ['two subjects in a list', MIXED], ['one line', 'HLDN has a score of 82.']])('%s', (_what, text) => {
    expect(letters(flat(text))).toBe(letters(text));
  });
  it('only the line that says when the figures were read moves, to the foot', () => {
    expect(answerShape(STRONG).asOf).toEqual(['These figures were read at 8:10 am on 19 Dec 2026.']);
    expect(letters(flat(STRONG))).toBe(letters(STRONG));
    // A line that carries more than the time stays where it was written.
    expect(answerShape(`${MARKET}\n\nMy analysis is based on public prices, last read at 8:10 am. HLDN reports on Wed 23 Dec.`).asOf).toEqual([]);
  });
  it('nothing in, nothing out', () => expect(answerShape(' \n ')).toEqual({ lead: null, parts: [], asOf: [] }));
});

describe('the layout', () => {
  it('gives each subject in a mixed list its own part, and an aside none', () => {
    expect(answerShape(THEME).lead).toBe('Nuclear and uranium are in an accelerating stage driven by data centre power demand.');
    expect(labels(THEME)).toEqual([[null, null], ['\u{1F9E9}', 'Companies'], ['\u26CF\uFE0F', 'Raw materials'], ['\u26A0\uFE0F', 'Tight points'], [null, null]]);
  });
  it('keeps one subject as one list, under one label', () => {
    const { parts } = answerShape(STRONG);
    expect(parts.map((p) => [p.label, p.added, p.items.length])).toEqual([['Setup', true, 0], [null, false, 2]]);
    expect(labels(MARKET)).toEqual([['\u{1F310}', 'Market']]);
  });
  it('labels nothing when a part is about two subjects', () => {
    expect(labels(MIXED)).toEqual([[null, null]]);
  });
  it('breaks one long block where the subject changes, a sentence to a line', () => {
    expect(answerShape(BLOCK).parts.map((p) => [p.label, p.lines.length])).toEqual([['Companies', 1], ['Raw materials', 1], ['Tight points', 3]]);
  });
  it('labels three parts at most and leaves the rest plain', () => {
    const text = `${BLOCK} US markets were down on Friday. The next HLDN quarterly earnings are on Wed 23 Dec.`;
    expect(answerShape(text).parts.map((p) => p.label)).toEqual(['Companies', 'Raw materials', 'Tight points', null, null]);
    expect(letters(flat(text))).toBe(letters(text));
  });
  it('puts no emoji or label on a refusal', () => {
    expect(labels(REFUSAL).flat().filter(Boolean)).toEqual([]);
    expect(answerShape(REFUSAL).parts.at(-1)!.items).toHaveLength(2);
  });
  it('puts a long run of names on its own line under a short lead', () => {
    const { lead, parts } = answerShape(NAMES);
    expect(lead).toBe('Lyra links several companies to the quantum computing theme, including:');
    expect(parts[0]!.lines[0]).toMatch(/^IonQ, .* and Linde plc\.$/);
  });
  it('leaves a short answer as it was written', () => {
    expect(answerShape("I don't have the price of copper. The scan covers eight names.\n\nTry gold.")).toMatchObject({
      lead: null, parts: [{ emoji: null, label: null, lines: ["I don't have the price of copper. The scan covers eight names."] }, { lines: ['Try gold.'] }], asOf: [],
    });
  });
  it('does not end a sentence inside a name or a number', () => {
    expect(answerShape(`Quantum Computing Inc. is one of them. BRK.B rose 1.5% in U.S. Trading.\n- One\n- Two`)).toMatchObject({ lead: 'Quantum Computing Inc. is one of them.', parts: [{ lines: ['BRK.B rose 1.5% in U.S. Trading.'] }] });
  });
  it('shows no stray markdown', () => {
    const { lead, parts } = answerShape('**HLDN** scores `82`.\n\n**What stands out**\n* **RSI:** 46.1\n* MACD is recovering');
    expect(lead).toBe('HLDN scores 82.');
    expect(parts[0]).toMatchObject({ label: 'What stands out', items: [{ label: 'RSI', text: '46.1' }, { label: null, text: 'MACD is recovering' }] });
  });
  it('uses no pattern an older phone browser cannot read', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/lib/ai/answer-shape.ts', 'utf8')).not.toMatch(/\(\?<[=!]/);
  });
});
