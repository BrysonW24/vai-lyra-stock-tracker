// @vitest-environment jsdom
/**
 * Undo on an account (migration 115) returns a note when it kept a lot the reader changed since the buy,
 * or did not bring back a lot removed since. The trade log shows that note, as it does on the device.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function account(note: string | null) {
  const log = {
    id: 'log-1', symbol: 'AMD', currency: 'USD', side: 'buy', status: 'applied', source: 'chat',
    fill_price: 120, cash_delta: -600, quantity_delta: 5,
    created_at: '2026-12-11T00:00:00Z', undone_at: null,
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/trades' && init?.method === 'DELETE') {
      return { ok: true, json: async () => ({ ok: true, data: { id: 'log-1', symbol: 'AMD', cashAvailable: 1000, note } }) };
    }
    if (url === '/api/trades') return { ok: true, json: async () => ({ ok: true, logs: [log] }) };
    return { ok: true, json: async () => ({ ok: true, reasons: [] }) };
  }));
}

async function undo() {
  render(<TradeLogView />);
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Undo trade' }));
  return screen.findByText(/Trade undone for AMD/);
}

it('shows the note an account undo returns when the reader changed the lot since', async () => {
  const note = "You changed AMD after this trade, so Lyra only took the trade's shares off. Check its average cost.";
  account(note);
  const status = (await undo()).closest('[role="status"]')!;
  expect(status.textContent).toContain(note);
});

it('says the whole book was restored when an account undo returns no note', async () => {
  account(null);
  const status = (await undo()).closest('[role="status"]')!;
  expect(status.textContent).toContain('Your holdings and any saved cash balance have been restored.');
});
