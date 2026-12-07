// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeJournal } from '@/components/trades/TradeJournal';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = url.startsWith('/api/signals/') ? { ok: true, signal: { score: 64, status: 'watchlist_setup' } } : { ok: true, account: false, owner: null, reasons: [] };
      return new Response(JSON.stringify(body));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the journal on a device', () => {
  it('saves the reason with the reading and shows both back', async () => {
    render(<TradeJournal trades={[{ id: 'local-1', symbol: 'NVDA', created_at: new Date().toISOString() }]} />);
    fireEvent.change(await screen.findByLabelText('Your reason for the NVDA trade'), { target: { value: 'Pullback to my level' } });
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText('Pullback to my level')).toBeTruthy();
    expect(screen.getByText('Engine when you wrote it: score 64, watchlist setup.')).toBeTruthy();
    expect(screen.getByText('30 days on: not there yet. 90 days on: not there yet.')).toBeTruthy();
    expect(screen.getByText(/Saved on this device only\./)).toBeTruthy();
  });
});
