// @vitest-environment jsdom
/** V5-050: a trend that scored 0/15 and sits a third under its 200-day line is not called constructive. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { reading, SetupScorecard } from '@/components/tickers/SetupScorecard';
import type { SignalRow } from '@/types/scanner';

afterEach(cleanup);
const sig = { rsi: 33.7, macdHistogram: -0.12, macdState: 'Negative', distanceFromLow: 4, priceVsSma200: -33.9, volumeRatio: 0.73 } as unknown as SignalRow;

describe('trend word follows the trend score', () => {
  it.each([[0, 'weak trend'], [50, 'mixed trend'], [95, 'constructive trend']])('a factor at %i percent of its max reads %s', (pct, word) => {
    expect(reading(sig, 'trendScore', pct).band).toBe(word);
  });
  it('renders a weak trend, never constructive, for 0 of 15', () => {
    const signal = { ...sig, score: 40, status: 'no_signal', scoreBreakdown: { rsiScore: 25, macdScore: 10, priceLocationScore: 15, trendScore: 0, volumeScore: 0 } } as unknown as SignalRow;
    const { container } = render(<SetupScorecard signal={signal} />);
    expect(container.textContent).toContain('weak trend');
    expect(container.textContent).not.toContain('constructive trend');
  });
});
