// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { formatCurrency, formatWholeCurrency } from '@/lib/format';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('renders mixed saved currencies and keeps malformed currency amounts visible', async () => {
  const logs = ([['US', 'USD'], ['AU', 'AUD'], ['BAD', 'US dollars'], ['LEGACY', null]] as const)
    .map(([symbol, currency]) => ({
      id: symbol, symbol, currency, side: 'buy', status: 'undone', source: null,
      fill_price: 12.5, cash_delta: -25, quantity_delta: 2,
      created_at: '2026-12-11T00:00:00Z', undone_at: '2026-12-11T00:00:00Z',
    }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, logs }) }));
  render(<TradeLogView />);
  await screen.findByText('BAD');

  for (const [symbol, currency] of [['US', 'USD'], ['AU', 'AUD'], ['LEGACY', 'USD']]) {
    const row = within(screen.getByText(symbol).closest('tr')!);
    expect(row.getByText('Bought')).toBeTruthy();
    expect(row.getByText(formatCurrency(12.5, currency))).toBeTruthy();
    expect(row.getByText(formatWholeCurrency(25, currency))).toBeTruthy();
  }
  const malformed = within(screen.getByText('BAD').closest('tr')!);
  expect(malformed.getByText('12.50 (currency unknown)')).toBeTruthy();
  expect(malformed.getByText('25.00 (currency unknown)')).toBeTruthy();
});
