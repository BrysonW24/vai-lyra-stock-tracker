// @vitest-environment jsdom
/** A trade with no saved currency is named by its listing: .AX is AUD, a London name is never read as dollars. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const row = (symbol: string, currency: string | null) => ({
  id: symbol, symbol, side: 'buy', notional_value: 1000, quantity_delta: 10, fill_price: 100, cash_delta: -1000,
  status: 'applied', source: 'chat', created_at: '2026-12-10T01:00:00Z', undone_at: null, currency,
});

it('shows a plain number for VOD.L and a dollar sign for NVDA and BHP.AX', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true, logs: [row('VOD.L', null), row('NVDA', null), row('BHP.AX', null)] }) }));
  const { container } = render(<TradeLogView />);
  await screen.findByText('VOD.L');
  const text = container.textContent ?? '';
  expect(text).toContain('100.00 (currency unknown)');
  expect(text).toMatch(/(?<!A)\$100\.00/);
  expect(text).toContain('A$100.00');
});

it('shows no dollar sign, on the row or its undo, where the saved currency may have been filled in', async () => {
  // What /api/trades hands back for an old Australian trade saved as US dollars.
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true, logs: [row('BHP.AX', 'unknown')] }) }));
  const { container } = render(<TradeLogView />);
  await screen.findByText('BHP.AX');
  expect(container.textContent).toContain('100.00 (currency unknown)');
  expect(container.textContent).not.toContain('$');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  const sheet = await screen.findByRole('dialog');
  expect(sheet.textContent).toContain('BHP.AX at 100.00 (currency unknown)');
});
