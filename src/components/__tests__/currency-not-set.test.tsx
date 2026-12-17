// @vitest-environment jsdom
/** A reader with no saved currency is told so and sent to Your money; nothing is drawn in US dollars on their behalf. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CURRENCY_SETUP_HREF, CurrencyNotSet } from '@/components/CurrencyNotSet';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { formatCurrency } from '@/lib/format';
import { bookTotals, bookOf } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

afterEach(cleanup);

const aud = { symbol: 'BHP.AX', currency: 'AUD', marketValue: 1000, costBasis: 900, unrealisedPnl: 100, quantity: 10, averageBuyPrice: 90, price: 100 } as unknown as PortfolioHolding;

describe('currency not set', () => {
  it('says so and links to Your money', () => {
    render(<CurrencyNotSet />);
    expect(screen.getByText("Your currency isn't set.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set it in Your money' }).getAttribute('href')).toBe(CURRENCY_SETUP_HREF);
    expect(CURRENCY_SETUP_HREF).toBe('/onboarding?beat=capital&only=1');
  });

  it('leads a book with no saved currency by the currency the holdings are in, never US dollars', () => {
    expect(bookTotals([aud], null, 0, null).currency).toBe('AUD');
    expect(bookOf({ portfolio: [aud], baseCurrency: null }).currency).toBe('AUD');
  });

  it('never converts with no saved currency: each currency keeps its own total, and an empty book has no currency', () => {
    const usd = { symbol: 'NVDA', currency: 'USD', marketValue: 500, costBasis: 400, unrealisedPnl: 100, quantity: 2, averageBuyPrice: 200, price: 250 } as unknown as PortfolioHolding;
    const fx = { asOf: '10 Dec', usdPer: { AUD: 0.65 } };
    const mixed = bookTotals([aud, usd], null, 0, fx);
    expect(mixed.currency).toBe('AUD');
    expect(mixed.value).toBe(1000);
    expect(mixed.note).toContain('US$500.00 in USD (no exchange rate applied)');
    expect(bookTotals([], null, 0, fx).currency).toBe('');
    expect(formatCurrency(1234.5, '')).toBe('1,234.5');
  });

  it('shows a signed-in reader with none saved plain numbers and the notice, not US$', () => {
    const { container } = render(<SimulationLab portfolio={[]} signals={[]} baseCurrency={null} />);
    expect(screen.getByText("Your currency isn't set.")).toBeTruthy();
    expect(container.textContent).not.toContain('US$');
    expect(container.textContent).not.toMatch(/\(USD\)/);
  });

  it('keeps the example tour in US dollars when nobody is signed in', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    expect(screen.queryByText("Your currency isn't set.")).toBeNull();
  });

  it('uses a saved currency as it is', () => {
    const { container } = render(<SimulationLab portfolio={[]} signals={[]} baseCurrency="aud" />);
    expect(container.textContent).toMatch(/\(AUD\)/);
    expect(screen.queryByText("Your currency isn't set.")).toBeNull();
  });
});
