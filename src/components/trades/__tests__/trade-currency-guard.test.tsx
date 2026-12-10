// @vitest-environment jsdom
/** A stored currency that is not a valid three-letter code must not blank the trade log (RangeError from Intl). */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TradeLogView, tradeCurrency } from '@/components/trades/TradeLogView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const log = (id: string, currency: string | null) => ({ id, symbol: 'NVDA', side: 'buy', notional_value: 500, quantity_delta: 3, fill_price: 166.5, cash_delta: -500, status: 'applied', source: 'chat', created_at: '2026-12-01T00:00:00Z', undone_at: null, currency });

describe('trade log currency guard', () => {
  it('reads anything but a three-capital-letter code as USD', () => {
    for (const bad of ['', 'aud', 'AU', 'AUDD', ' US', null, undefined]) expect(tradeCurrency(bad)).toBe('USD');
    expect(tradeCurrency('AUD')).toBe('AUD');
  });

  it('still shows every row when one has an empty currency', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, logs: [log('a', ''), log('b', 'AUD')] })));
    render(<TradeLogView />);
    await waitFor(() => expect(document.body.textContent).toContain('$500.00'));
    expect(document.body.textContent).toContain('A$500.00');
  });
});
