// @vitest-environment jsdom
/** Row 474: screens that described the same fact in different words, or with a made-up one, now agree. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SignalRow } from '@/types/scanner';

const configured = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured.on,
  createSupabaseBrowserClient: () => null,
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: () => undefined }) }));
vi.mock('@/lib/prime-setups', () => ({
  derivePrimeSetups: (signals: SignalRow[]) => ({
    prime: [],
    approaching: signals.map((signal) => ({ signal, tier: 'approaching', confirming: 3, reasons: [] })),
    closingInTotal: signals.length,
    primeTotal: 0,
  }),
  risingNote: () => null,
}));

import { SimpleScores } from '@/components/simple/SimpleScores';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { MacroContextStrip } from '@/components/MacroContextStrip';
import { PrimeSetupsBoard } from '@/components/PrimeSetupsBoard';
import { SignalTable } from '@/components/SignalTable';
import { deriveSignalEvents } from '@/lib/signal-events';
import type { MacroSnapshot } from '@/lib/macro-context';

afterEach(cleanup);

const sig = {
  symbol: 'AMD', companyName: 'AMD', close: 100, rsi: 50, rsiDelta: 0, macdHistogram: 0.5, histDelta: 0.1, score: 52, scoreDelta: 29,
  priceChange1d: 0, volumeRatio: 1, lastAlert: 'Strong setup', lifecycleState: 'new', macdState: 'flat', status: 'No Signal', actionState: 'hold', distanceFromLow: 0.05, priceVsSma20: 0, priceVsSma50: 0, priceVsSma200: 0,
  lastUpdated: '2026-06-11T09:00:00.000Z',
} as unknown as SignalRow;

describe('row 474', () => {
  it('V5B-023: the engine tag is "closing in", never "watch" (that word is the user\'s own list)', () => {
    const data = { ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', portfolio: [], watchlist: [], signals: [{ ...sig, status: 'watchlist_setup' }], latestRun: { ...demoDashboardData.latestRun, timeframe: '1h', finishedAt: '2026-12-07T09:00:00Z' } } as unknown as DashboardData;
    const { container } = render(<SimpleScores data={data} />);
    const closing = container.querySelector('[data-closing]')?.textContent ?? '';
    expect(closing).toContain('1 closing in');
    expect(closing).not.toMatch(/\d+ watch\b/);
  });

  it('V5B-025: no Last Alert column on Solo, and the sample alert text is not shown', () => {
    configured.on = false;
    render(<SignalTable signals={[sig]} />);
    expect(screen.queryByText('Last Alert')).toBeNull();
    expect(screen.queryByText('Strong setup')).toBeNull();
  });

  it('V5B-025: the column stays where alerts are real', () => {
    configured.on = true;
    render(<SignalTable signals={[sig]} />);
    expect(screen.getAllByText('Last Alert').length).toBeGreaterThan(0);
  });

  it('V5B-024: a closing-in name is not a rival "Watch" verdict', () => {
    render(<PrimeSetupsBoard signals={[sig]} />);
    expect(screen.queryByText('Watch')).toBeNull();
    expect(screen.getAllByText('Closing in').length).toBeGreaterThan(0);
  });

  it('V5B-026: an event is stamped with the bar it happened on, not the time the page opened', () => {
    const now = new Date('2026-06-11T10:00:00.000Z');
    const events = deriveSignalEvents([{ ...sig, macdHistogram: 0.2, histDelta: 0.5 }], now);
    expect(events[0].detectedAt).toBe('2026-06-11T09:00:00.000Z');
  });

  it('V5B-027: each seeded figure says it is sample, and live ones do not', () => {
    const data: MacroSnapshot = {
      country: 'Australia', countryCode: 'AU', stance: 'hold', stanceLabel: 'RBA hold', asOf: '2026-06-06',
      indicators: [{ label: 'Cash rate', value: '4.83%' }, { label: 'AUD/USD', value: '0.6526', changePct: 0.5 }],
      chartPackUrl: 'https://rba.gov.au', chartPackLabel: 'Chart pack', isDemo: true, liveOverlay: ['AUD/USD'],
    } as MacroSnapshot;
    const { container } = render(<MacroContextStrip data={data} />);
    const cash = [...container.querySelectorAll('span')].filter((n) => n.textContent === 'Cash rate')[0].parentElement!;
    const aud = [...container.querySelectorAll('span')].filter((n) => n.textContent === 'AUD/USD')[0].parentElement!;
    expect(cash.querySelector('[data-mark="sample"]')?.textContent).toBe('Sample');
    expect(aud.querySelector('[data-mark]')).toBeNull();
    expect(screen.queryByText('Partial')).toBeNull();
  });
});
