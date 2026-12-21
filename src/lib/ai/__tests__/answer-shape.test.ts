/**
 * Ask's layout. The first test is the one that matters: laying an answer out never adds, drops or changes its words.
 * The answers are the free models' own, from the made-up-company run of 21 Dec 2026.
 */
import { describe, expect, it } from 'vitest';
import { answerShape } from '@/lib/ai/answer-shape';
import { figuresOnlyAnswer } from '@/lib/ai/figures-answer';
import { demoDashboardData } from '@/lib/demo-data';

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

/** Everything on the card, top to bottom. */
const drawn = (text: string) => {
  const { lead, parts, asOf } = answerShape(text);
  return [lead, ...parts.flatMap((p) => [...p.lines, ...p.items.map((x) => (x.label ? `${x.label}: ${x.text}` : x.text))]), ...asOf].filter(Boolean);
};

describe('an answer reads in the order it was written', () => {
  it("keeps the figures-only answer's last line under its figures", () => {
    const text = figuresOnlyAnswer('How are NVDA and AMD scoring?', { ...demoDashboardData, signals: demoDashboardData.signals.map((row) => ({ ...row, sample: false })) }, null, [], 'unavailable');
    const last = text.split('\n').at(-1)!;
    expect(text.split('\n').at(-2)).toMatch(/^- /);
    expect(drawn(text).at(-1)).toBe(last);
  });
  it('keeps words that follow a list with no blank line after it', () => {
    expect(drawn('The strongest are:\n- HLDN: score 82\n- CNDL: score 78\nNone of these is a recommendation.').at(-1)).toBe('None of these is a recommendation.');
  });
  it.each(['The last scan at 8:10 am gave it a score of 82.', "These prices were read at 6:00 am, so today's 9% fall is not in them."])('never sets a real answer in small print: %s', (line) => {
    const { asOf } = answerShape(`HLDN moved.\n\n${line}\n\n- RSI: 44\n- MACD: up`);
    expect(asOf).toEqual([]);
  });
  it('keeps every number a line opens with', () => {
    expect(drawn('78. That is a strong score for NVDA.')).toEqual(['78. That is a strong score for NVDA.']);
    expect(drawn('Four stand out:\n1. HLDN: 82\n2. CNDL: 78\n3. ARMT: 71\n4. HRWU: 64')).toEqual(['Four stand out:', '1. HLDN: 82', '2. CNDL: 78', '3. ARMT: 71', '4. HRWU: 64']);
  });
  it('does not cut the main point at an initial or at a.m.', () => {
    const rest = ' It was planned.\n- RSI: 44\n- MACD: up';
    expect(answerShape(`Colette M. Kress sold 5,000 shares on Monday.${rest}`).lead).toBe('Colette M. Kress sold 5,000 shares on Monday.');
    expect(answerShape(`Prices were read at 6:00 a.m. Sydney time.${rest}`).lead).toBe('Prices were read at 6:00 a.m. Sydney time.');
  });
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
  it.each([
    ['the score beside a CFO purchase', 'HLDN has several things to weigh.\n\n- The CFO bought 12,000 shares on 15 Dec 2026.\n- The score is 71.\n- Revenue was $58 million.'],
    ['a 10-Q written with a hyphen that does not break', 'HLDN has several things to weigh.\n\n- The score is 71.\n- The 10\u2011Q says the backlog fell 14%.'],
    ['three subjects in one sentence', 'HLDN is steady.\n\nThe macro regime is neutral, VIX is 16.8, and there are no upcoming catalysts.\n\n- One\n- Two'],
    ['something Lyra does not have', 'HLDN is steady.\n\nIt does not contain any information regarding HLDN winning a government contract.\n\n- One\n- Two'],
    ['what the scan leaves out', 'HLDN is steady.\n\nThe scan gives a score and an RSI. It does not contain price forecasts.\n\n- One\n- Two'],
    ['a risk it says is not there', 'HLDN is steady.\n\nHLDN has no known risks on the scan.\n\n- One\n- Two'],
  ])('puts no label on %s', (_what, text) => expect(labels(text).flat().filter(Boolean)).toEqual([]));
  it.each(["The RBA cash rate is not included in Lyra's data.", 'No, I am a research copilot.', 'There are no insider trades for HLDN.'])('treats this as a refusal: %s', (lead) => {
    expect(labels(`${lead}\n\n- S&P500: -0.42%\n- Nasdaq: -0.77%`)).toEqual([[null, null]]);
  });
  it('still labels a setup that is not in the band', () => {
    expect(labels('HLDN is weakening.\n\n- RSI is 57.9, which is not in the reset band.\n- MACD is weakening.')).toEqual([['\u{1F3AF}', 'Setup']]);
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
  it('keeps abbreviations, quoted punctuation and fractional moves intact when splitting a phone answer', () => {
    const opening = 'The U.S. scan puts HLDN at 64.5.';
    const followUp = '“Did copper cause it?” There is no evidence for that. Copper fell 1.8%.';
    const { lead, parts } = answerShape(opening + ' ' + followUp);
    expect(lead).toBe(opening);
    expect(parts.flatMap((part) => part.lines).join(' ')).toBe(followUp);
  });
});
