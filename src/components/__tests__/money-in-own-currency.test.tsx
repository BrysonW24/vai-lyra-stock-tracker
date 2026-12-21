// @vitest-environment jsdom
/** Audit v3 B30 and B32: a reader whose currency is not USD never sees a US-dollar figure written as theirs. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/onboarding-summary', async (orig) => ({ ...(await orig<object>()), loadOnboardingSummary: () => null }));

import { TradePlanCard } from '@/components/plan/TradePlanCard';
import { dayInWords } from '@/lib/local-day';
import { TradeLogView } from '@/components/trades/TradeLogView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const symbol = { symbol: 'NVDA', close: 132.82 } as never;
const plan = (baseCurrency: string) =>
  render(<TradePlanCard symbols={[symbol]} defaultAccountSize={5000} baseCurrency={baseCurrency} defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);

describe('trade plan for a signed-in reader', () => {
  it.each([
    ['missing', { audPerUsd: null, rateSession: null }],
    ['stale', { audPerUsd: 1.5, rateSession: '2020-01-01' }],
  ])('keeps the entry blank when the rate is %s', async (_case, body) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body))));
    plan('AUD');
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect((screen.getByRole('textbox', { name: /^Price you would buy at/ }) as HTMLInputElement).value).toBe('');
    expect(screen.getByText('Enter a buy price in AUD: no exchange rate was available.')).toBeTruthy();
  });

  it('converts the USD close with a dated rate before sizing in AUD', async () => {
    const session = new Date().toISOString().slice(0, 10);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: session }))));
    plan('AUD');
    await waitFor(() => expect((screen.getByRole('textbox', { name: /^Price you would buy at/ }) as HTMLInputElement).value).toBe('199.23'));
    const shown = (screen.getByText('Shown in AUD.').closest('[role="status"]')?.textContent ?? '').replace(/\s+/g, ' ');
    expect(shown).toContain('US closes use 1.5 AUD per USD.');
    expect(shown).toContain(`Yahoo Finance, ${dayInWords(session).split(' ')[0]} close.`);
  });

  it('still starts a USD reader on the close', () => {
    plan('USD');
    expect((screen.getByRole('textbox', { name: /^Price you would buy at/ }) as HTMLInputElement).value).toBe('132.82');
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
