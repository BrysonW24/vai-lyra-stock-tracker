// @vitest-environment jsdom
/** Row 481 (V5B-035, 036, 040, 045): Solo screens say the true reason, one wording, what a price is as of, and where cash is set. */
import { lastBarIsFinal } from '@/lib/live-signals';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WatchlistSource } from '@/components/watchlist/WatchlistIntro';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
vi.mock('@/lib/onboarding-summary', async (orig) => ({ ...(await orig<object>()), loadOnboardingSummary: () => null }));

import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { PriceAsOfTile } from '@/components/PriceAsOfTile';
import { TradePlanCard } from '@/components/plan/TradePlanCard';
import { TradingViewChart } from '@/components/TradingViewChart';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { scoreBandsText, SCORE_BANDS_SENTENCE } from '@/lib/score-bands';
import { watchRuleReason } from '@/lib/watch-rule-reason';
import type { WatchlistRow } from '@/types/scanner';

afterEach(cleanup);

const nvda = {
  symbol: 'NVDA', companyName: 'NVIDIA', currentPrice: 132.82, targetBuyZone: 120, targetSignalScore: 60, signalScore: 60,
  scoreDelta: 37, triggerState: 'not_ready', distanceToTarget: 10.7, levelUnchecked: false, notes: '',
  explanation: { missingConfirmation: ['Volume confirmation is weak.'] },
} as unknown as WatchlistRow;

describe('V5B-035 the unmet gate comes first', () => {
  it('names price against the buy level before the engine volume note', () => {
    expect(watchRuleReason(nvda)).toBe('Price $132.82 is $12.82 above your $120.00. Score 60 meets your 60.');
    // The reason sits behind each row's "More" on the one list.
    render(<WatchTriggers rows={[nvda]} signals={[]} soloMode={false} simple />);
    const text = document.querySelector('[data-watch-list] [data-watch-reason]')?.textContent ?? '';
    expect(text.indexOf('$12.82 above your $120.00')).toBeGreaterThan(-1);
    expect(text.indexOf('$12.82 above')).toBeLessThan(text.indexOf('Volume confirmation is weak'));
  });
});

describe('V5B-036 one wording for the score lines', () => {
  it('uses one sentence and makes no alert claim on Solo', () => {
    expect(scoreBandsText(false)).toBe(SCORE_BANDS_SENTENCE);
    expect(scoreBandsText(false).toLowerCase()).not.toContain('alert');
    // The add form's More names the bands in the one line under the list (watchlist.html, "Adding"
    // frame). That line joins its parts with a dot, so the sentence's own full stop is left off there.
    render(<><AddWatchRuleForm /><WatchlistSource closeDay={null} soloMode /></>);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const text = document.body.textContent ?? '';
    expect(text).toContain('60 or more is worth watching, 75 or more is a strong setup');
    expect(text).not.toContain('strong setup (60+)');
  });
});

describe('V5B-040 what the price is as of', () => {
  it('calls the chart delayed, not live', () => {
    const { container } = render(<TradingViewChart symbol="NVDA" exchange="NASDAQ" />);
    expect(container.textContent).toContain('delayed market data');
    expect(container.textContent).not.toContain('live market data');
  });

  it('says latest daily close, with the fetch time as small print', () => {
    render(<PriceAsOfTile daily final sample={false} lastUpdated={new Date(Date.now() - 28_000).toISOString()} />);
    expect(screen.getByText('Price as of')).toBeTruthy();
    expect(screen.getByText('Latest daily close')).toBeTruthy();
    expect(screen.getByText(/^fetched /)).toBeTruthy();
  });

  it('never says close over a price that is still moving (mid-session)', () => {
    render(<PriceAsOfTile daily sample={false} lastUpdated={new Date(Date.now() - 28_000).toISOString()} />);
    expect(screen.queryByText('Latest daily close')).toBeNull();
    expect(screen.getByText('Latest daily price')).toBeTruthy();
    expect(screen.getByText(/session may still be open/)).toBeTruthy();
  });

  it('lastBarIsFinal is false from 9:30am to 4pm New York and true once the close has settled', () => {
    // Thursday 10 Dec 2026: the session runs 14:30Z to 21:00Z (EST).
    const bars = { time: [Date.parse('2026-12-10T14:30:00Z') / 1000], period: { start: Date.parse('2026-12-10T14:30:00Z') / 1000, end: Date.parse('2026-12-10T21:00:00Z') / 1000 } };
    expect(lastBarIsFinal(bars, Date.parse('2026-12-10T17:00:00Z'))).toBe(false);
    expect(lastBarIsFinal(bars, Date.parse('2026-12-10T21:05:00Z'))).toBe(false);
    expect(lastBarIsFinal(bars, Date.parse('2026-12-10T21:11:00Z'))).toBe(true);
  });

  it('How Lyra works states the same bands as the engine', () => {
    const { container } = render(<HowLyraWorks />);
    expect(container.textContent).toContain(SCORE_BANDS_SENTENCE);
    expect(container.textContent).not.toContain('60+ = watchlist');
  });
});

describe('V5B-045 where cash is really set', () => {
  it('links the plan note to guided setup, not a settings field that does not exist', () => {
    render(<TradePlanCard symbols={[{ symbol: 'NVDA', close: 132.82 } as never]} defaultAccountSize={5000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile={false} />);
    // One name opens its plan, where the example account says where cash is set.
    const link = screen.getByRole('link', { name: 'Your money, in setup' });
    // A finished account opens the Capital answer directly, without replaying setup.
    expect(link.getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
    expect(document.body.textContent).not.toContain('cash in settings');
  });
});
