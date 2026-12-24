import { describe, expect, it } from 'vitest';
import { biggestFall, riskLine, type RiskFacts } from '@/lib/trading/paper-risk';

const point = (date: string, value: number) => ({ date, value });
const YEAR = { currency: 'USD', points: [point('2025-12-26', 80), point('2026-07-14', 96.4), point('2026-10-09', 74.2), point('2026-12-23', 84.1)] };
const FACTS: RiskFacts = { results: null, today: '2026-12-24', checkDay: '2027-01-04', year: null, sale: null, prices: YEAR };
const LOSS = { netIncome: -310_000_000, end: '2025-12-31' };
const SALE = { usd: 1_200_000, day: '2026-12-10' };

describe('what could go wrong', () => {
  it('is results due before the first check, ahead of everything else', () => {
    expect(riskLine({ ...FACTS, year: LOSS, sale: SALE, results: { day: '2026-12-31', source: 'Finnhub' } })).toEqual({
      fact: 'Its next results are due Thu 31 Dec.',
      from: "Before Lyra's first check on Mon 4 Jan (Finnhub).",
    });
    expect(riskLine({ ...FACTS, results: { day: '2027-01-04', source: null } }).from).toBe("The day of Lyra's first check on Mon 4 Jan.");
  });

  it('says results dated today may already be out', () => {
    expect(riskLine({ ...FACTS, year: LOSS, results: { day: '2026-12-24', source: 'Finnhub' } })).toEqual({ fact: 'It reports results today.', from: 'They may already be out (Finnhub).' });
  });

  it('then a loss last year, then a sale by an insider', () => {
    expect(riskLine({ ...FACTS, year: LOSS, sale: SALE })).toEqual({ fact: 'It made a loss last year, US$310m.', from: 'Annual report for 2025, filed with the SEC.' });
    expect(riskLine({ ...FACTS, year: { ...LOSS, end: '2026-06-30' } }).from).toBe('Annual report for the year to 30 June 2026, filed with the SEC.');
    expect(riskLine({ ...FACTS, year: { ...LOSS, netIncome: 5 }, sale: SALE })).toEqual({ fact: 'An insider sold US$1.2m of its shares.', from: 'Sold on Thu 10 Dec, filed with the SEC (Form 4).' });
  });

  it('and otherwise its biggest fall in the past year, whatever its size, with both prices and days', () => {
    expect(riskLine(FACTS)).toEqual({ fact: 'Its biggest fall in the past year was 23%.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' });
    const calm = { currency: 'AUD', points: [point('2025-12-29', 10), point('2026-05-04', 9.9), point('2026-12-23', 10.5)] };
    expect(riskLine({ ...FACTS, prices: calm }).fact).toBe('Its biggest fall in the past year was 1.0%.');
  });

  it('says how far back the prices go when that is not a year', () => {
    expect(riskLine({ ...FACTS, prices: { currency: 'USD', points: YEAR.points.slice(1) } }).fact).toBe('Its biggest fall since 14 July was 23%.');
  });

  it('never says a share has no risk: with nothing read, Lyra could not check', () => {
    for (const prices of [null, { currency: 'USD', points: [] }, { currency: 'USD', points: [point('2026-12-23', 84)] }]) {
      expect(riskLine({ ...FACTS, prices })).toEqual({
        fact: 'Lyra could not check what could go wrong.',
        from: 'Its past prices could not be read just now, which does not mean there is no risk.',
      });
    }
  });

  it('measures a fall from the highest close before it, not from the highest of the year', () => {
    expect(biggestFall([point('a', 100), point('b', 50), point('c', 200), point('d', 150)])).toMatchObject({ pct: 50, top: { date: 'a' }, bottom: { date: 'b' } });
  });
});
