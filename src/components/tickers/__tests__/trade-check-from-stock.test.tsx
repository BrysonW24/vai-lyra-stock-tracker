// @vitest-environment jsdom
/**
 * "Check a trade first" on a stock's page, followed to where it leads: Portfolio's trade check opens with that stock
 * in it. The stock is handed over, never put in the address.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeCheckRow } from '@/components/portfolio/TradeCheckRow';
import { TickerActions } from '@/components/tickers/TickerActions';
import { oneNameLimit } from '@/lib/size-limit';
import type { PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  window.sessionStorage.clear();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, audPerUsd: 1.5 })));
  // A tap on a link would otherwise ask jsdom to load the page.
  document.addEventListener('click', stay, true);
});
afterEach(() => {
  cleanup();
  document.removeEventListener('click', stay, true);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});
const stay = (event: Event) => event.preventDefault();

// Made-up holding, in the shape Portfolio hands the row.
const nvda = { symbol: 'NVDA', quantity: 10, averagePrice: 80, currentPrice: 100.123456, marketValue: 1000, currency: 'USD', purchaseDate: '2026-01-05' } as unknown as PortfolioHolding;
const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

/** Taps the link on the stock's page, then draws the row at the address the link names. */
function follow(symbol: string, tap: MouseEventInit = {}) {
  render(<TickerActions symbol={symbol} watching mode="supabase" check />);
  const link = screen.getByRole('link', { name: `Check a trade in ${symbol} first` });
  expect(link.textContent).toBe('Check a trade first');
  fireEvent.click(link, tap);
  const href = link.getAttribute('href')!;
  cleanup();
  // What a person looks at is their own: it is never in the address.
  expect(href).toBe('/portfolio#check-buy');
  window.history.replaceState(null, '', href);
  return render(<ul><TradeCheckRow holdings={[nvda]} base="AUD" limit={oneNameLimit()} /></ul>).container.querySelector('details')!;
}

describe('the trade check, from a stock page', () => {
  it('opens on a held stock with its last price, on the buying side', () => {
    const row = follow('NVDA');
    expect(row.open).toBe(true);
    expect([box('Ticker').value, box('Price per share').value, box('Shares').value]).toEqual(['NVDA', '100.1235', '']);
    expect(screen.getByRole('button', { name: 'Buying' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('opens on a stock that is not held with the name in and the price left to type', () => {
    const row = follow('KESTR');
    expect(row.open).toBe(true);
    expect([box('Ticker').value, box('Price per share').value]).toEqual(['KESTR', '']);
  });

  it('hands nothing over when the link is opened in another tab: the row there opens empty', () => {
    const row = follow('NVDA', { ctrlKey: true });
    expect(row.open).toBe(true);
    expect(box('Ticker').value).toBe('');
  });

  it('is not offered unless the page asks for it', () => {
    render(<TickerActions symbol="NVDA" watching mode="supabase" />);
    expect(screen.queryByRole('link', { name: /Check a trade/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Log a trade' })).toBeTruthy();
  });
});
