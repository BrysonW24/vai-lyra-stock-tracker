// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeCheckRow } from '@/components/portfolio/TradeCheckRow';
import { plannedReason } from '@/lib/trade-check';
import type { PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const nvda = { symbol: 'NVDA', quantity: 10, averagePrice: 80, marketValue: 1000, currency: 'USD', purchaseDate: new Date(Date.now() - 100 * 86_400_000).toISOString().slice(0, 10) } as PortfolioHolding;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Check a trade first', () => {
  it('shows nothing and reads nothing until there is a trade to check', () => {
    render(<ul><TradeCheckRow holdings={[nvda]} base="AUD" /></ul>);
    type('Ticker', 'nvda');
    type('Shares', '1e3');
    type('Price per share', '100');
    expect(screen.queryByRole('region', { name: 'What this trade would do' })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('puts the cost, the size and the tax date of a sale together', async () => {
    render(<ul><TradeCheckRow holdings={[nvda]} base="AUD" /></ul>);
    fireEvent.click(screen.getByRole('button', { name: 'Selling' }));
    type('Ticker', 'nvda');
    type('Shares', '4');
    type('Price per share', '100');
    const facts = (await screen.findByRole('region', { name: 'What this trade would do' })).textContent;
    expect(facts).toContain('You get');
    expect(facts).toContain('Cost to buy and sell');
    expect(facts).toContain('Gain before tax');
    expect(facts).toMatch(/capital gains tax discount\.\s*You reach 12 months after \d+ \w{3} \d{4}, 26\d days away\./);
    expect(facts).not.toMatch(/should|recommend/i);
    // Breaking even is only a buyer's question.
    expect(facts).not.toContain('would have to rise');
    fireEvent.click(screen.getByRole('button', { name: 'Buying' }));
    expect(screen.getByRole('region', { name: 'What this trade would do' }).textContent).toContain('would have to rise');
  });

  it('keeps the reason on this device under the ticker', () => {
    render(<ul><TradeCheckRow holdings={[]} base="AUD" /></ul>);
    type('Ticker', 'cba.ax');
    type('Why this trade?', 'Below my target');
    expect(plannedReason('CBA.AX')).toBe('Below my target');
  });
});
