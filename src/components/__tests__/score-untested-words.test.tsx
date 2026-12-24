// @vitest-environment jsdom
/**
 * Two places told a reader to buy on the score alone: a Strong score on a held name ("an opportunity ... size any
 * add"), and a watched name at its levels ("the signal has confirmed ... Your move"). The score's market test has no
 * verdict yet, so each now says what happened and that the score is not yet shown to beat the average scanned stock.
 * The row and its link stay.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { WatchlistTriggerBoard } from '@/components/WatchlistTriggerBoard';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import type { PortfolioHolding, WatchlistRow } from '@/types/scanner';

afterEach(cleanup);

const UNTESTED = 'not yet shown to beat the average scanned stock';
/** Words that make the score a go-ahead. */
const GO_AHEAD = /your move|confirmed|opportunity|size any add|add on/i;

const watched = (over: Partial<WatchlistRow>) =>
  ({
    symbol: 'AMD', companyName: 'AMD', category: 'Chips', targetBuyZone: 100, currentPrice: 99, distanceToTarget: -1, signalScore: 78, scoreDelta: 4,
    signalStatus: 'strong_setup', triggerState: 'triggered', targetSignalScore: 75, scanned: true, rsi: 44, macdHistogram: -0.1, volumeRatio: 1.2,
    alertStatus: '', notes: '', explanation: {}, ...over,
  }) as unknown as WatchlistRow;

describe('a watched name at its levels', () => {
  it.each([
    ['with a price level', watched({}), 'Both levels reached'],
    ['on the score alone', watched({ targetBuyZone: null }), 'Score target reached'],
  ])('%s says what was reached and that the score is untested', (_name, row, lead) => {
    const { container } = render(<WatchlistTriggerBoard rows={[row]} />);
    const text = container.textContent ?? '';
    expect(text).toContain(lead);
    expect(text).toContain('78');
    expect(text).toContain(UNTESTED);
    expect(text).not.toMatch(GO_AHEAD);
    expect(container.querySelector('a[href="/tickers/AMD"]')).toBeTruthy();
  });
});

describe('a Strong score on a name already held', () => {
  const holding = {
    symbol: 'NVDA', companyName: 'NVIDIA', quantity: 10, averageCost: 100, currentPrice: 104, marketValue: 1040, unrealisedPnl: 40, unrealisedPnlPercent: 4,
    portfolioWeight: 10, signalScore: 81, scoreDelta: 6, signalStatus: 'strong_setup', riskState: 'opportunity', scanned: true,
  } as unknown as PortfolioHolding;

  it.each([[false], [true]])('keeps the card and says the score is untested where it speaks directly (direct=%s)', (direct) => {
    const card = computePortfolioActions({ holdings: [holding], direct }).find((action) => action.kind === 'add_opportunity');
    expect(card).toBeTruthy();
    const text = `${card!.title} ${card!.detail}`;
    expect(text).toContain('NVDA');
    expect(text).not.toMatch(GO_AHEAD);
    if (direct) {
      expect(text).toContain('score 81');
      expect(text).toContain(UNTESTED);
    }
  });
});
