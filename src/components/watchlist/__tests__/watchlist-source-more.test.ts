/** The line under the Watchlist keeps where its prices are from, and their day, while the add form's More is open. */
import { describe, expect, it } from 'vitest';
import { watchlistSource } from '@/components/watchlist/WatchlistIntro';
import { lastCloseWords } from '@/lib/price-as-of';
import { SCORE_BANDS_LINES } from '@/lib/score-bands';

describe('the line under the Watchlist while More is open', () => {
  it('keeps the close and its source, then adds the score bands', () => {
    const { lines } = watchlistSource({ closeDay: 'Wed 23 Dec', from: 'Yahoo Finance', formMore: true, soloMode: false });
    expect(lines).toEqual([`${lastCloseWords('Wed 23 Dec', 'Yahoo Finance')}.`, ...SCORE_BANDS_LINES]);
  });

  it('keeps the source when the prices share no close', () => {
    const { lines } = watchlistSource({ closeDay: null, from: 'Yahoo Finance', formMore: true, soloMode: false });
    expect(lines).toEqual(['Prices from Yahoo Finance.', ...SCORE_BANDS_LINES]);
  });

  it('makes up no source when none is known', () => {
    expect(watchlistSource({ closeDay: null, formMore: true, soloMode: false }).lines).toEqual([...SCORE_BANDS_LINES]);
  });
});
