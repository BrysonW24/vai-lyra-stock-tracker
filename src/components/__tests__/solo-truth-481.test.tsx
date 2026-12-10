// @vitest-environment jsdom
/** Row 481 (V5B-035, 036, 040, 045): Solo screens say the true reason, one wording, what a price is as of, and where cash is set. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
vi.mock('@/lib/onboarding-summary', async (orig) => ({ ...(await orig<object>()), loadOnboardingSummary: () => null }));

import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { PriceAsOfTile } from '@/components/PriceAsOfTile';
import { TradePlanCard } from '@/components/plan/TradePlanCard';
import { TradingViewChart } from '@/components/TradingViewChart';
import { TriggerExplanations } from '@/components/watchlist/WatchTriggers';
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
    render(<TriggerExplanations rows={[nvda]} signals={[]} soloMode={false} />);
    const text = document.body.textContent ?? '';
    expect(text.indexOf('$12.82 above your $120.00')).toBeGreaterThan(-1);
    expect(text.indexOf('$12.82 above')).toBeLessThan(text.indexOf('Volume confirmation is weak'));
  });
});

describe('V5B-036 one wording for the score lines', () => {
  it('uses one sentence and makes no alert claim on Solo', () => {
    expect(scoreBandsText(false)).toBe(SCORE_BANDS_SENTENCE);
    expect(scoreBandsText(false).toLowerCase()).not.toContain('alert');
    render(<AddWatchRuleForm />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('60 or more is worth watching, 75 or more is a strong setup.');
    expect(text).not.toContain('strong setup (60+)');
  });
});

describe('V5B-040 what the price is as of', () => {
  it('calls the chart delayed, not live', () => {
    const { container } = render(<TradingViewChart symbol="NVDA" />);
    expect(container.textContent).toContain('delayed market data');
    expect(container.textContent).not.toContain('live market data');
  });

  it('says latest daily close, with the fetch time as small print', () => {
    render(<PriceAsOfTile daily sample={false} lastUpdated={new Date(Date.now() - 28_000).toISOString()} />);
    expect(screen.getByText('Price as of')).toBeTruthy();
    expect(screen.getByText('Latest daily close')).toBeTruthy();
    expect(screen.getByText(/^fetched /)).toBeTruthy();
  });
});

describe('V5B-045 where cash is really set', () => {
  it('links the plan note to guided setup, not a settings field that does not exist', () => {
    render(<TradePlanCard symbols={[{ symbol: 'NVDA', close: 132.82 } as never]} defaultAccountSize={5000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile={false} />);
    const link = screen.getByText('guided setup');
    expect(link.getAttribute('href')).toBe('/onboarding');
    expect(document.body.textContent).not.toContain('cash in settings');
  });
});
