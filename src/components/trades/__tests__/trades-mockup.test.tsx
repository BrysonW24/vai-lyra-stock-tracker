// @vitest-environment jsdom
/**
 * The Trade log mockup's two words a reader sees first: the Solo empty state (one line, one more line,
 * one button) and the reason prompt in an opened trade ("Why did you buy it?"). Undo's confirm and the
 * Log a trade sheet are covered in trade-log-undo-648.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'USD', cashAvailable: 1000 } });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/trades') return { json: async () => ({ demo: true }) };
    if (url === '/api/trades/reasons') return { json: async () => ({ ok: true, reasons: [] }) };
    return { json: async () => ({ valid: true, price: 150 }) };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the Trade log, as drawn', () => {
  it('on Solo with nothing logged: one line, one more line, one Log a trade button', () => {
    render(<TradeLogView solo />);
    expect(screen.getByText('No trades logged yet.')).toBeTruthy();
    expect(screen.getByText('Log a buy or a sell to keep your record.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Log a trade' })).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/Use the form above|tell Lyra/);
  });

  it('asks "Why did you buy it?" in an opened bought trade', async () => {
    render(<TradeLogView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log a trade' }));
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log trade' }));
    await screen.findByText('Logged: bought 1 NVDA at 150. Undo it from the list below.');
    const row = await screen.findByRole('button', { name: /^BUY NVDA 1 shares at .*, reason$/ });
    fireEvent.click(row);
    expect(await screen.findByText('Why did you buy it?')).toBeTruthy();
    expect(screen.getByLabelText('Your reason for the NVDA trade')).toBeTruthy();
  });

  it('says a buy larger than the saved cash is refused for that reason, not for the ticker', async () => {
    render(<TradeLogView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log a trade' }));
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log trade' }));
    expect(await screen.findByText('This buy costs more than the cash you have saved in Lyra, so it was not logged.')).toBeTruthy();
    expect(screen.queryByText(/Check the ticker is one Lyra can read/)).toBeNull();
  });
});
