// @vitest-environment jsdom
/** The three smaller findings from the 7 Dec feature walk. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import { runErrorText } from '@/components/paper-bot/paper-bot-types';
import { MarketUniverseSelector } from '@/components/onboarding/MarketUniverseSelector';
import { StrategyPicker } from '@/components/onboarding/StrategyPicker';
import { getStrategyList } from '@/lib/strategy';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

afterEach(() => {
  cleanup();
  push.mockReset();
});

function search(text: string) {
  render(<TickerQuickSearch />);
  const input = screen.getByLabelText('Search a ticker');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

describe('header search', () => {
  it('opens the company when Return follows a company name', () => {
    search('palo');
    expect(push).toHaveBeenCalledWith('/tickers/PANW');
  });

  it('still opens a symbol that is not in the scan', () => {
    search('cba');
    expect(push).toHaveBeenCalledWith('/tickers/CBA');
  });

  it.each(['ASX:CBA', 'CBA.ASX', 'CBA.AX'])('keeps the Australian listing for %s', (typed) => {
    search(typed);
    expect(push).toHaveBeenCalledWith('/tickers/CBA.AX');
  });
});

describe('strategy step', () => {
  it('does not promise the watchlist, which comes before it', () => {
    render(<StrategyPicker value={{ strategyId: getStrategyList()[0].id, overrides: {} }} onChange={() => {}} onNext={() => {}} />);
    expect(screen.queryByText('Next: Watchlist')).toBeNull();
    expect(screen.getByText('Continue').tagName).toBe('BUTTON');
  });
});

describe('paper bot without a model key', () => {
  it('says so in words', () => {
    expect(runErrorText('no_key')).toMatch(/Add your own model key/);
    expect(runErrorText('Unknown symbol.')).toBe('Unknown symbol.');
  });
});

describe('setup in Solo (no Supabase)', () => {
  it('does not claim an hourly scan of ~100 names', () => {
    const { container } = render(<MarketUniverseSelector selection={{} as never} onChange={() => {}} onNext={() => {}} />);
    expect(container.textContent).not.toMatch(/~100|hourly\./);
    expect(container.textContent).toMatch(/Without an account/);
  });
});
