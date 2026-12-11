// @vitest-environment jsdom
/** V5-050: a trend that scored 0/15 and sits a third under its 200-day line is not called constructive. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { reading, SetupScorecard } from '@/components/tickers/SetupScorecard';
import type { SignalRow } from '@/types/scanner';

afterEach(cleanup);
const sig = { rsi: 33.7, macdHistogram: -0.12, macdState: 'Negative', distanceFromLow: 4, priceVsSma200: -33.9, volumeRatio: 0.73 } as unknown as SignalRow;

describe('trend word follows the trend score', () => {
  it.each([[0, 'weak trend'], [50, 'mixed trend']])('a factor at %i percent of its max reads %s', (pct, word) => {
    expect(reading(sig, 'trendScore', pct).band).toBe(word);
  });
  // The engine gives 10 of 15 only up to 5% below the average, so a high score pairs with a price at or above the line,
  // or at most a few percent under it: never a third under.
  it('a factor at 95 percent with the price above the average reads constructive trend', () => {
    expect(reading({ ...sig, priceVsSma200: 4 } as unknown as SignalRow, 'trendScore', 95).band).toBe('constructive trend');
  });
  it('a factor at 95 percent with the price 3% under the average reads holding near its average', () => {
    expect(reading({ ...sig, priceVsSma200: -3 } as unknown as SignalRow, 'trendScore', 95).band).toBe('holding near its average');
  });
  it('a strong trend score with the price below the average is not called constructive', () => {
    const below = { ...sig, priceVsSma200: -3.2 } as unknown as SignalRow;
    expect(reading(below, 'trendScore', 67).band).toBe('holding near its average');
    expect(reading({ ...sig, priceVsSma200: 4 } as unknown as SignalRow, 'trendScore', 67).band).toBe('constructive trend');
  });
  it('renders a weak trend, never constructive, for 0 of 15', () => {
    const signal = { ...sig, score: 40, status: 'no_signal', scoreBreakdown: { rsiScore: 25, macdScore: 10, priceLocationScore: 15, trendScore: 0, volumeScore: 0 } } as unknown as SignalRow;
    const { container } = render(<SetupScorecard signal={signal} />);
    expect(container.textContent).toContain('weak trend');
    expect(container.textContent).not.toContain('constructive trend');
  });
});

describe('row 570: band words follow the reading', () => {
  it('RSI 36.4 with 0.98x volume says in the band and confirms, never "wants" beside a met reading', () => {
    const signal = { ...sig, rsi: 36.4, volumeRatio: 0.98, distanceFromLow: 4, macdHistogram: -0.1, macdState: 'Recovering', score: 60, status: 'watchlist_setup', scoreBreakdown: { rsiScore: 10, macdScore: 10, priceLocationScore: 10, trendScore: 5, volumeScore: 2 } } as unknown as SignalRow;
    const text = render(<SetupScorecard signal={signal} />).container.textContent ?? '';
    expect(text).toContain('RSI 36.4');
    expect(text).toContain('in the band 35-50');
    expect(text).toContain('0.98x volume');
    expect(text).toContain('0.8x+ - confirms');
    expect(text).not.toContain('wants 35-50');
    expect(text).not.toContain('wants 0.8x+');
  });
});

it.each([
  [{ scoredOn: 'hourly' }, false, 'hourly bars'],
  [{ scoredOn: 'daily' }, true, 'daily bars'],
  [{ sample: true }, true, 'bars'],
] as const)('renders the actual lookback units for %j', (basis, solo, units) => {
  const signal = { ...sig, ...basis, score: 40, status: 'no_signal', scoreBreakdown: { rsiScore: 10, macdScore: 10, priceLocationScore: 10, trendScore: 10, volumeScore: 0 } } as SignalRow;
  const text = render(<SetupScorecard signal={signal} solo={solo} />).container.textContent;
  expect(text).toContain(`low over 60 ${units}`);
  expect(text).toContain(`moving average of 200 ${units}`);
});
