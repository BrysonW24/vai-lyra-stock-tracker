// @vitest-environment jsdom
/**
 * The Explore: Signal Radar mockup's opened name, "why it scored": a row opens in place to the score and
 * its status, the engine's five parts with the reading behind each, how setups with the same status did
 * over 20 trading days (from the track record, read once on the first opening and never on load), and
 * Open. The ticker itself stays a link to its page.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));

import { RadarList } from '@/components/radar/RadarList';
import { WhyItScored, type StatusRecord } from '@/components/radar/WhyItScored';
import { demoDashboardData } from '@/lib/demo-data';
import type { HorizonStat, TrackRecordGroup } from '@/lib/track-record';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const signal: SignalRow = {
  ...demoDashboardData.signals[0]!,
  symbol: 'NVDA',
  companyName: 'Nvidia',
  score: 88,
  scoreDelta: 6,
  status: 'strong_setup',
  scoreBreakdown: { rsiScore: 22, macdScore: 27, priceLocationScore: 14, trendScore: 12, volumeScore: 13 },
  rsi: 44.2,
  macdState: 'Rising',
  distanceFromLow: 4,
  priceVsSma200: 3.2,
  volumeRatio: 1.6,
  sample: false,
  lastUpdated: '2026-12-13T22:05:00Z',
};

const month = (n: number, winRatePct: number | null): HorizonStat => ({ horizon: '20d', n, winRatePct, avgReturnPct: 1, medianReturnPct: 1, bestPct: 5, worstPct: -5 });
const group = (n: number, winRatePct: number | null): TrackRecordGroup => ({ signalStatus: 'strong_setup', totalRows: n, newest: '2026-12-10', horizons: [month(n, winRatePct)] });
const ready = (groups: TrackRecordGroup[], measured = true): StatusRecord => ({ kind: 'ready', measured, groups, to: '2026-12-10' });

let calls: string[] = [];
beforeEach(() => {
  installMemoryStorage();
  calls = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify({ ok: true, provenance: 'measured', groups: [group(100, 61)], window: { from: '2026-01-02', to: '2026-12-10' } }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a name opened on the radar', () => {
  it('shows the score with its status and change, and the five engine parts in order with their readings', () => {
    render(<WhyItScored signal={signal} record={null} />);
    expect(screen.getByText('Score, out of 100')).toBeTruthy();
    expect(screen.getByText('Strong · up 6 since the last scan')).toBeTruthy();
    const parts = screen.getByText('What it scored on').nextElementSibling!;
    expect([...parts.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Selling pressure22 of 25RSI 44',
      'Momentum27 of 30MACD rising',
      'Against its 60-day low14 of 154.0% above',
      'Long-term trend12 of 15+3.2% against its 200-day average',
      'Volume against usual13 of 151.60x',
    ]);
    expect(screen.getByRole('link', { name: 'Open NVDA' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(screen.getByRole('link', { name: 'See the track record' }).getAttribute('href')).toBe('/track-record');
  });

  it('says how setups with the same status did over 20 trading days, with the count and the date', () => {
    render(<WhyItScored signal={signal} record={ready([group(100, 61)])} />);
    expect(screen.getByText('61% of 100 strong setups rose more than 0.3% within 20 trading days.')).toBeTruthy();
    expect(screen.getByText('One stock can signal more than once, so the count overlaps.')).toBeTruthy();
    expect(screen.getByText(/^Signals to 10 Dec 2026/)).toBeTruthy();
  });

  it('shows the count and no rate under 20 results, and says so when there are none', () => {
    const few = render(<WhyItScored signal={signal} record={ready([group(12, 75)])} />);
    expect(screen.getByText('Only 12 strong setups have a 20-day result so far.')).toBeTruthy();
    expect(screen.getByText('That is too few to judge.')).toBeTruthy();
    expect(screen.queryByText(/75%/)).toBeNull();
    few.unmount();
    render(<WhyItScored signal={signal} record={ready([], false)} />);
    expect(screen.getByText('No strong setups have a 20-day result yet.')).toBeTruthy();
  });

  it('says plainly when the track record could not be read', () => {
    render(<WhyItScored signal={signal} record={{ kind: 'error' }} />);
    expect(screen.getByText('Lyra could not read the track record.')).toBeTruthy();
  });

  it('opens in place on the radar, keeps the ticker a link, and reads the track record once, only when opened', async () => {
    const { container } = render(
      <RadarList signals={[signal, { ...signal, symbol: 'AMD', score: 64 }]} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />,
    );
    expect(calls).toEqual([]);
    const nvda = container.querySelector('li')!;
    expect(within(nvda).getAllByRole('link', { hidden: false })[0]!.getAttribute('href')).toBe('/tickers/NVDA');
    const opener = within(nvda).getByRole('button', { name: 'Why NVDA scored 88' });
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(opener);
    expect(opener.getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(within(nvda).getByText('61% of 100 strong setups rose more than 0.3% within 20 trading days.')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Why AMD scored 64' }));
    expect(calls).toEqual(['/api/track-record']);
  });

  it('keeps every line at 12px or more', () => {
    const { container } = render(<WhyItScored signal={signal} record={ready([group(100, 61)])} />);
    const small = [...container.querySelectorAll('*')].filter((el) => /(^|\s)text-\[(9|10|10\.5|11)px\]/.test(el.getAttribute('class') ?? ''));
    expect(small.map((el) => el.textContent)).toEqual([]);
  });
});
