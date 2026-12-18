// @vitest-environment jsdom
/**
 * Home's "Scores at a glance" rows open the radar on that band (home-widgets-extras.html), and the list
 * that opens is exactly as long as the count that was tapped: both use scoreBandOf (lib/score-bands.ts)
 * with the scan's own lines. A name can score in the strong band and still not be "strong" by status,
 * so the band is a score filter, not the Strong chip.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadarList } from '@/components/radar/RadarList';
import { SimpleScores, scoreBands } from '@/components/simple/SimpleScores';
import { demoDashboardData } from '@/lib/demo-data';
import { parseScoreBand, SCORE_BAND_ORDER, scoreBandOf } from '@/lib/score-bands';
import type { DashboardData, SignalRow, SignalStatus } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

const base = demoDashboardData.signals[0]!;
const row = (symbol: string, score: number | null, status: SignalStatus = 'no_signal'): SignalRow => ({
  ...base,
  symbol,
  companyName: `${symbol} Inc`,
  score: score as number,
  status,
  scoreDelta: 0,
  sample: false,
  lastUpdated: '2026-12-13T22:05:00Z',
});

// Lines that are not the defaults, so a number typed anywhere would show up as a wrong count.
const EDGES = { alert: 80, watchlist: 50 };
const SIGNALS: SignalRow[] = [
  row('AAA', 91, 'strong_setup'),
  row('BBB', 84, 'weakening'), // strong band by score, not strong by status
  row('CCC', 80, 'watchlist_setup'), // exactly on the strong line
  row('DDD', 79, 'strong_setup'), // strong by status, watch band by score
  row('EEE', 50),
  row('FFF', 49.5),
  row('GGG', 12, 'overextended'),
  row('HHH', null), // no score: in no band
];
const data: DashboardData = {
  ...demoDashboardData,
  generatedFrom: 'supabase',
  thresholds: { ...demoDashboardData.thresholds, ...EDGES },
  latestRun: { ...demoDashboardData.latestRun, status: 'success', finishedAt: new Date().toISOString(), tickersScanned: SIGNALS.length },
  signals: SIGNALS,
} as DashboardData;

const radar = (band?: 'strong' | 'watch' | 'below') =>
  render(
    <RadarList
      signals={SIGNALS}
      groups={{}}
      portfolioSymbols={[]}
      watchlistSymbols={[]}
      solo={false}
      readAt="2026-12-13T22:05:00Z"
      readToday
      initialBand={band}
      bandEdges={data.thresholds}
    />,
  );
const tickers = (container: HTMLElement) =>
  [...container.querySelectorAll('a[href^="/tickers/"]')].filter((link) => !link.closest('[hidden]')).map((link) => link.getAttribute('href')!.slice(9));

describe('Scores at a glance opens the radar on a band', () => {
  it('each band row links to the radar filtered to that band', () => {
    const { container } = render(<SimpleScores data={data} />);
    const hrefs = [...container.querySelectorAll('a[href^="/radar?band="]')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/radar?band=strong', '/radar?band=watch', '/radar?band=below']);
    expect(screen.getByRole('link', { name: /^Strong, 80 and over: 3 names/ })).toBeTruthy();
  });

  it.each(SCORE_BAND_ORDER)('the %s list is exactly as long as the count Home shows', (band) => {
    const count = scoreBands(data)[band];
    const { container } = radar(band);
    const shown = tickers(container);
    expect(shown).toHaveLength(count);
    expect(shown.every((symbol) => scoreBandOf(SIGNALS.find((s) => s.symbol === symbol)!.score, EDGES) === band)).toBe(true);
    expect(container.querySelector('[data-band-note]')?.textContent).toContain(`${count} ${count === 1 ? 'name' : 'names'}`);
  });

  it('the strong band is a score filter: a weakening name at 84 is in it, a strong setup at 79 is not', () => {
    const { container } = radar('strong');
    expect(tickers(container)).toEqual(['AAA', 'BBB', 'CCC']);
    expect(container.querySelector('[data-band-note]')?.textContent).toContain('Scores 80 and over, from Home');
  });

  it('"Show every score" clears the band and shows every name again', () => {
    const { container } = radar('below');
    expect(tickers(container)).toEqual(['FFF', 'GGG']);
    fireEvent.click(screen.getByRole('button', { name: 'Show every score' }));
    expect(container.querySelector('[data-band-note]')).toBeNull();
    expect(tickers(container)).toHaveLength(SIGNALS.length);
  });

  it('combines with Which names: both must hold', () => {
    const { container } = radar('strong');
    fireEvent.click(screen.getByRole('button', { name: 'Strong' }));
    // Strong by status AND 80 or over by score.
    expect(tickers(container)).toEqual(['AAA']);
  });

  it('ignores a band value it does not know', () => {
    expect(parseScoreBand('strong')).toBe('strong');
    expect(parseScoreBand('STRONG')).toBeNull();
    expect(parseScoreBand('all')).toBeNull();
    expect(parseScoreBand(undefined)).toBeNull();
    expect(parseScoreBand(['watch'])).toBeNull();
  });
});
