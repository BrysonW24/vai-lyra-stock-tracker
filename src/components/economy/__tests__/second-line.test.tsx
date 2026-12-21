// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The report replaces a Simple-mode link's address on a phone, so it reads the router.
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }) }));

import { EconomyReport } from '@/components/economy/EconomyReport';
import { secondLine } from '@/components/economy/figure-words';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

const live = (id: string, over: object) => indicator(id, { provenance: 'live', history: [], ...over });

describe('the line under a tile figure (explore-economy.html)', () => {
  it('moves a level in points between the figures as shown, or says it did not move', () => {
    expect(secondLine(live('cashRate', { value: 4.6, previous: 4.36, period: '2026-10' }), [])).toEqual({ text: 'Up 0.24 pts', move: 1 });
    expect(secondLine(live('unemployment', { value: 4.75, previous: 4.62, period: '2026-10' }), [])).toEqual({ text: 'Up 0.2 pts', move: 1 });
    expect(secondLine(live('savingRatio', { value: 6.2, previous: 6.5, period: '2026-Q2' }), [])).toEqual({ text: 'Down 0.3 pts', move: -1 });
    // 4.718 and 4.652 both show as 4.7%, so the tile does not claim a move the figure does not show.
    expect(secondLine(live('unemployment', { value: 4.718, previous: 4.652, period: '2026-10' }), [])).toEqual({ text: 'No change', move: 0 });
  });

  it('says "in a month" for the bond yield only when the reading before is a month back', () => {
    const history = [{ period: '2026-10', value: 5.265 }, { period: '2026-11', value: 4.993 }];
    expect(secondLine(live('bondYield10', { value: 4.993, previous: 5.265, period: '2026-11', history }), []))
      .toEqual({ text: 'Down 0.27 pts in a month', move: -1 });
    // 5.265 shows as 5.26%, so the move is the 0.27 between the two figures a reader sees.
    expect(secondLine(live('bondYield10', { value: 4.993, previous: 5.265, period: '2026-11' }), []).text).toBe('Down 0.27 pts');
  });

  it('moves a growth rate from one rate to another', () => {
    expect(secondLine(live('wages', { value: 3.4, previous: 3.2, period: '2026-Q2' }), [])).toEqual({ text: expect.stringMatching(/^Up from \+?3\.2%$/), move: 1 });
    expect(secondLine(live('wages', { value: 3.2, previous: 3.2, period: '2026-Q2' }), [])).toEqual({ text: 'No change', move: 0 });
  });

  it('compares the daily dollar with the reading a month before, and says nothing when the history does not reach it', () => {
    const chartHistory = [{ period: '2026-11-13', value: 0.65 }, { period: '2026-12-16', value: 0.659 }, { period: '2026-12-17', value: 0.66 }];
    // A month before 17 Dec is 17 Nov; the last reading by then is Friday 13 Nov.
    expect(secondLine(live('dollar', { unit: 'usd', value: 0.66, previous: 0.659, period: '2026-12-17', chartHistory }), []))
      .toEqual({ text: 'Up 1.5% in a month', move: 1 });
    expect(secondLine(live('dollar', { unit: 'usd', value: 0.66, previous: 0.659, period: '2026-12-17', chartHistory: chartHistory.slice(1) }), []))
      .toEqual({ text: '', move: 0 });
  });

  it('names what a figure is where the render does, and the companion series', () => {
    expect(secondLine(live('homeLoanRate', { value: 9.27, previous: 9.27, period: '2026-11' }), []).text).toBe('Standard variable rate');
    expect(secondLine(live('commodityPrices', { value: 3.8, previous: 2.1, period: '2026-11' }), []).text).toBe('RBA index');
    expect(secondLine(live('termsOfTrade', { value: -2, previous: 1, period: '2026-Q3' }), []).text).toBe('Export against import prices');
    expect(secondLine(live('currentAccount', { value: -5, previous: -4.4, period: '2026-Q3' }), []).text).toBe('Share of GDP');
    const cpi = JUNE_2026.find((i) => i.id === 'cpi')!;
    expect(secondLine(cpi, JUNE_2026)).toEqual({ text: 'Trimmed mean 3.6%', move: 0 });
    expect(secondLine(JUNE_2026.find((i) => i.id === 'gdp')!, JUNE_2026)).toEqual({ text: '+0.4% in the quarter', move: 1 });
  });

  it('colours a move by which way is good for households, and leaves a series with no such side in the render\'s grey', () => {
    const worse = JUNE_2026.map((i) => i.id === 'unemployment' ? { ...i, value: 5.0, previous: 4.7 } : i);
    render(<EconomyReport read={readEconomy(worse)} today="2026-12-15" />);
    // Each tile is a link to its figure's page, named by its reading.
    const change = (name: string, words: string) => [...document.querySelectorAll('a[href^="/economy/"][aria-label] span')]
      .find((span) => span.closest('a')?.getAttribute('aria-label')?.startsWith(`${name} `) && span.textContent === words)!;
    expect(change('Unemployment', 'Up 0.3 pts').className).toContain('text-negative');
    expect(change('GDP growth', '+0.4% in the quarter').className).toContain('text-positive');
    expect(change('Average cash rate', 'Up 0.24 pts, Oct 2026').className).toContain('text-ink-2');
  });
});
