// @vitest-environment jsdom
/** Audit v3 B30 and B32: a reader whose currency is not USD never sees a US-dollar figure written as theirs. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/onboarding-summary', async (orig) => ({ ...(await orig<object>()), loadOnboardingSummary: () => null }));

import { TradePlanCard } from '@/components/plan/TradePlanCard';
import { TradeLogView } from '@/components/trades/TradeLogView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const symbol = { symbol: 'NVDA', close: 132.82 } as never;
const plan = (baseCurrency: string) =>
  render(<TradePlanCard symbols={[symbol]} defaultAccountSize={5000} baseCurrency={baseCurrency} defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);

describe('trade plan for a signed-in reader', () => {
  it('does not size a US-dollar close as Australian dollars', () => {
    const { container } = plan('AUD');
    const entry = container.querySelector('input[type="number"]') as HTMLInputElement;
    expect(Number(entry.value)).toBe(0);
    expect(screen.getByText(/Enter an AUD-converted/)).toBeTruthy();
  });

  it('still starts a USD reader on the close', () => {
    const { container } = plan('USD');
    expect(Number((container.querySelector('input[type="number"]') as HTMLInputElement).value)).toBe(132.82);
  });
});

describe('trade log', () => {
  it('writes an Australian-listed trade in dollars of its own currency', async () => {
    const log = { id: 'a', symbol: 'CBA.AX', side: 'buy', notional_value: 1000, quantity_delta: 6, fill_price: 170, cash_delta: -1000, status: 'applied', source: 'chat', created_at: '2026-12-01T00:00:00Z', undone_at: null, currency: 'AUD' };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, logs: [log] })));
    render(<TradeLogView />);
    await waitFor(() => expect(document.body.textContent).toContain('A$1,000.00'));
    expect(document.body.textContent).toContain('A$170.00');
  });

  it('writes a row with no saved currency as US dollars', async () => {
    const log = { id: 'b', symbol: 'NVDA', side: 'buy', notional_value: 500, quantity_delta: 3, fill_price: 166.5, cash_delta: -500, status: 'applied', source: 'chat', created_at: '2026-12-01T00:00:00Z', undone_at: null, currency: null };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, logs: [log] })));
    render(<TradeLogView />);
    await waitFor(() => expect(document.body.textContent).toContain('$500.00'));
    expect(document.body.textContent).not.toContain('A$');
  });
});
