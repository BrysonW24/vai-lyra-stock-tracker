import { describe, expect, it } from 'vitest';
import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow } from '@/types/scanner';

/** Made-up companies, C1 to C650, each with a name of its own. The top eight by score are the first eight. */
const row = (n: number): SignalRow => ({ ...demoDashboardData.signals[0]!, symbol: `C${n}`, companyName: `Halden${n} Works`, score: Math.max(1, 90 - n), status: 'no_signal' });
const scan = (size: number, more: Partial<DashboardData> = {}): DashboardData => ({
  ...demoDashboardData, generatedFrom: 'supabase', mode: 'supabase', portfolio: [], watchlist: [], tickers: [], signals: Array.from({ length: size }, (_, i) => row(i + 1)), ...more,
});
const lineOf = (data: DashboardData, options: Parameters<typeof buildGrounding>[3] = {}) =>
  buildGrounding(data, new Date('2026-12-26T01:00:00Z'), undefined, options).split('\n').find((line) => line.startsWith('SCANNED SYMBOLS'))!;
const held = (symbol: string) => ({ ...demoDashboardData.portfolio[0]!, symbol });
const watched = (symbol: string) => ({ ...demoDashboardData.watchlist[0]!, symbol });

describe('with 650 names on the scan', () => {
  it('finds every one of them, by its ticker or its company name', () => {
    const data = scan(650);
    for (const n of [1, 199, 200, 201, 499, 501, 650]) {
      expect(lineOf(data, { typed: `Is C${n} covered?` })).toMatch(new RegExp(`on the scan: C${n}\\.`));
      expect(lineOf(data, { typed: `Do you cover Halden${n}?` })).toMatch(new RegExp(`on the scan: C${n}\\.`));
    }
  });

  it('finds all of a long question, not only the first few names', () => {
    const wanted = Array.from({ length: 12 }, (_, i) => `C${600 + i}`);
    expect(lineOf(scan(650), { typed: `Which of these do you cover: ${wanted.join(', ')}?` })).toContain(`on the scan: ${wanted.join(', ')}.`);
  });

  it('always counts what the reader holds and watches, past the first dozen of each', () => {
    const holdings = Array.from({ length: 20 }, (_, i) => `C${300 + i}`);
    const watching = Array.from({ length: 20 }, (_, i) => `C${500 + i}`);
    const line = lineOf(scan(650, { portfolio: holdings.map(held), watchlist: watching.map(watched) }), { typed: 'How is the market?', deviceNames: ['C640'] });
    for (const symbol of [...holdings, ...watching, 'C640']) expect(line, symbol).toMatch(new RegExp(`\\b${symbol}\\b`));
  });

  it('never claims a holding the scan does not have', () => {
    expect(lineOf(scan(650, { portfolio: [held('ZZQ')] }))).not.toContain('ZZQ');
  });

  it('never says a name missing from the line is not covered, and does not grow with the scan', () => {
    const line = lineOf(scan(650), { typed: 'Is Marrowfield covered?' });
    expect(line).toContain('650 in all');
    expect(line).not.toContain('only a name missing from it is not covered');
    expect(line).toContain('never say a name is not covered');
    expect(line.length).toBeLessThan(lineOf(scan(200)).length);
  });
});

describe('with a list short enough to send whole', () => {
  it('sends it as before, whatever is asked', () => {
    const data = scan(99);
    const whole = `SCANNED SYMBOLS (99): ${data.signals.map((s) => s.symbol).sort().join(', ')}. A name on this list IS on the scan; only a name missing from it is not covered.`;
    expect(lineOf(data)).toBe(whole);
    expect(lineOf(data, { typed: 'Is C40 covered?' })).toBe(whole);
  });

  it('says a listed name with no score is covered', () => {
    const tickers = [{ ...demoDashboardData.tickers[0]!, symbol: 'MRWF', companyName: 'Marrowfield Metals', isActive: true }, { ...demoDashboardData.tickers[0]!, symbol: 'OLDC', companyName: 'Oldcastle Cables', isActive: false }, { ...demoDashboardData.tickers[0]!, symbol: 'HNDL', companyName: 'Handleby Tools', isActive: true, scanEnabled: false }];
    const text = (typed: string) => buildGrounding(scan(99, { tickers }), new Date('2026-12-26T01:00:00Z'), undefined, { typed });
    expect(text('Do you cover Marrowfield?')).toContain('ALSO COVERED, WITH NO SCORE TO HAND: MRWF.');
    expect(text('Do you cover Oldcastle?')).not.toContain('ALSO COVERED');
    expect(text('Do you cover Handleby?')).not.toContain('ALSO COVERED');
    expect(text('How is C4?')).not.toContain('ALSO COVERED');
  });
});
