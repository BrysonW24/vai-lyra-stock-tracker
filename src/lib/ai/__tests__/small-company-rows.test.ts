import { describe, expect, it } from 'vitest';
import { wordsBesideRows } from '@/components/chat/row-words';
import { companyRows, MOST_COMPANY_ROWS, type StoredReasons } from '@/lib/ai/small-company-rows';
import { smallCompanies, withSmallCompanyRisk } from '@/lib/ai/small-company-risk';
import type { SignalRow } from '@/types/scanner';

const small = smallCompanies().filter((company) => company.symbol.length > 2 && company.risks.length > 0);
const [first, second, third, fourth] = small as [typeof small[0], typeof small[0], typeof small[0], typeof small[0]];
/** An answer that names these companies and no risk, as it leaves the guard: with the risk lines code adds. */
const answer = (...companies: typeof small) => withSmallCompanyRisk(companies.map(({ symbol }) => `${symbol} is here for a contract.`).join('\n'), '').text;
const draw = (text: string, more: Partial<Parameters<typeof companyRows>[0]> = {}) => companyRows({ text, signals: [], scanKnown: true, ...more });
const award = (symbol: string, date: string) => ({ kind: 'gov_award', symbol, agency: 'Example Agency', date, dateIs: 'signed', amountUsd: 48_000_000, purpose: null, sourceUrl: 'https://example.org/a', readAt: '2026-12-20T00:00:00Z' });

describe('the rows of the small companies an answer names', () => {
  it('puts the whole risk on the row, with its source and month, and takes out only that line', () => {
    const text = answer(first, second);
    const rows = draw(text);
    expect(rows.map(({ symbol }) => symbol)).toEqual([first.symbol, second.symbol]);
    for (const [at, company] of [first, second].entries()) {
      expect(rows[at]!.risk).toEqual({ fact: `Risk: ${company.risks.slice(0, 2).join('; ')}.`, source: "Lyra's notes of June 2026" });
    }
    const beside = wordsBesideRows(text, rows);
    expect(beside).not.toContain('Risk for');
    expect(beside).toBe(`${first.symbol} is here for a contract.\n${second.symbol} is here for a contract.`);
  });

  it('keeps the risk of a company past the last row in the words', () => {
    const text = answer(first, second, third, fourth);
    const rows = draw(text);
    expect(rows).toHaveLength(MOST_COMPANY_ROWS);
    const beside = wordsBesideRows(text, rows);
    const kept = beside.split('\n').filter((line) => line.startsWith('Risk for'));
    expect(kept).toHaveLength(1);
    expect(kept[0]).toContain(`Risk for ${fourth.symbol}, from Lyra's notes of June 2026: `);
  });

  it('leaves alone a line that is not exactly the one code adds, and a risk the model gave in its own words', () => {
    const changed = answer(first).replace(/\.$/, ', we think.');
    expect(draw(changed)[0]!.line).toBeUndefined();
    expect(wordsBesideRows(changed, draw(changed))).toBe(changed);
    const own = `${first.symbol} won a contract. The risk for ${first.symbol}: ${first.risks[0]}.`;
    expect(wordsBesideRows(own, draw(own))).toBe(own);
    expect(draw(own)[0]!.risk.fact).toContain(first.risks[0]);
  });

  it('gives every risk when the added line gives every risk', () => {
    const every = `${first.risks.join('; ')}.`;
    const text = `${first.symbol} won a contract.\n\nRisk for ${first.symbol}, from Lyra's notes of June 2026: ${every}`;
    expect(draw(text)[0]!.risk.fact).toBe(`Risk: ${every}`);
    expect(wordsBesideRows(text, draw(text))).toBe(`${first.symbol} won a contract.`);
  });

  it('gives the newest stored contract with its source and day', () => {
    const stored = { of: [first.symbol], reasons: { [first.symbol]: [award(first.symbol, '2026-09-15'), award(first.symbol, '2026-11-04')] } } as unknown as StoredReasons;
    expect(draw(answer(first), { stored })[0]!.reason).toEqual({ fact: 'Example Agency: US$48m committed so far', source: 'Contract signed 4 Nov, USAspending' });
  });

  it('never lets a read that failed, or was not made, read as none', () => {
    const reason = (stored?: StoredReasons) => draw(answer(first), { stored })[0]!.reason;
    expect(reason({ of: [first.symbol], reasons: null })!.fact).toBe('Contracts and insider purchases could not be read just now');
    expect(reason({ of: [first.symbol], reasons: {} })!.fact).toBe('No recent US contract or insider purchase found');
    expect(reason({ of: [second.symbol], reasons: {} })).toBeUndefined();
    expect(reason()).toBeUndefined();
  });

  it("takes Solo's own close over the scan, and never calls a name that close covered unscanned", () => {
    const row = { symbol: first.symbol, score: 72, close: 9.1, scoredDay: '2026-12-22' } as SignalRow;
    const close = { session: '2026-12-23', strong: [{ symbol: first.symbol, score: 81 }], covered: [first.symbol, second.symbol] };
    const rows = draw(answer(first, second), { signals: [row], close });
    expect(rows[0]).toMatchObject({ score: 81, scoredDay: '2026-12-23' });
    expect(rows[1]!.notScanned).toBeUndefined();
  });

  it('never says no price is held for a company the reader holds or watches with one', () => {
    const said = (own: Parameters<typeof companyRows>[0]['own']) => draw(answer(first), { own })[0]!.notScanned;
    // A holding and a watched name outside the shared scan, each priced by its owner's own read.
    expect(said([{ symbol: first.symbol, currentPrice: 9.1, signalScore: null }])).toBeUndefined();
    expect(said([{ symbol: second.symbol, currentPrice: 9.1, signalScore: null }, { symbol: first.symbol, currentPrice: 12, signalScore: 64 }])).toBeUndefined();
    // Scored there with no price: not scanned would be untrue. A device's book sends no prices, so nothing is claimed.
    expect(said([{ symbol: first.symbol, currentPrice: NaN, signalScore: 64 }])).toBeUndefined();
    expect(said([{ symbol: first.symbol }])).toBeUndefined();
    // Held with no price and no score, or another name's price: still true.
    expect(said([{ symbol: first.symbol, currentPrice: NaN, signalScore: null }])).toBe(true);
    expect(said([{ symbol: second.symbol, currentPrice: 9.1, signalScore: 70 }])).toBe(true);
  });

  it('gives a scanned company its price with where and which day it is from, which can be newer than its score', () => {
    const row = { symbol: first.symbol, score: 72, close: 9.1, priceChange1d: 1.8, scoredDay: '2026-12-22', priceDay: '2026-12-23', priceFinal: true } as SignalRow;
    const [drawn] = draw(answer(first), { signals: [row] });
    expect(drawn!.scoredDay).toBe('2026-12-22');
    expect(drawn!.price!.price).toContain('9.10');
    expect(drawn!.price!.move.text).toContain('+1.8%');
    expect(drawn!.price!.from).toBe('Yahoo Finance, Wed 23 Dec');
    expect(draw(answer(first), { signals: [{ ...row, close: NaN }] })[0]!.price).toEqual({ price: 'No price', move: { text: 'Not read today', tone: 'flat' } });
    expect(draw(answer(first))[0]!.price).toBeUndefined();
  });

  it('gives a scanned company its score and day, and never calls one unscanned when the scan is not known', () => {
    const row = { symbol: first.symbol, score: 72, close: 9.1, scoredDay: '2026-12-23' } as SignalRow;
    expect(draw(answer(first), { signals: [row] })[0]).toMatchObject({ score: 72, scoredDay: '2026-12-23' });
    expect(draw(answer(first), { signals: [row] })[0]!.notScanned).toBeUndefined();
    expect(draw(answer(first))[0]).toMatchObject({ notScanned: true });
    for (const unknown of [draw(answer(first), { scanKnown: false }), draw(answer(first), { signals: [{ ...row, sample: true }] })]) {
      expect(unknown[0]!.notScanned).toBeUndefined();
      expect(unknown[0]!.score).toBeUndefined();
    }
  });
});
