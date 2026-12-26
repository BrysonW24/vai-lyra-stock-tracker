// @vitest-environment jsdom
/** A reader with no saved currency is told so and sent to Your money; nothing is drawn in US dollars on their behalf. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CURRENCY_FOR_GOAL_HREF, CURRENCY_SETUP_HREF, CurrencyNotSet } from '@/components/CurrencyNotSet';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { formatCurrency } from '@/lib/format';
import { bookTotals, bookOf, currencyNotSetLines } from '@/lib/portfolio-totals';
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

  it('from Set a goal, opens the same step with the way back to the goal', () => {
    render(<CurrencyNotSet leftOut="Choose it first, so your goal has one." href={CURRENCY_FOR_GOAL_HREF} />);
    expect(screen.getByRole('link', { name: 'Set it in Your money' }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1&then=goal');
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
    // The boxes carry no unit, as drawn: the currency is in the words and on every amount.
    expect(screen.getByText('AMD is priced in US dollars.')).toBeTruthy();
    expect(screen.getByText('Enter its price in A$.')).toBeTruthy();
    expect(container.textContent).toContain('A$5,000');
    expect(container.textContent).not.toContain('US$');
    expect(screen.queryByText("Your currency isn't set.")).toBeNull();
  });
});

describe('what the notice says is left out', () => {
  const usd = { symbol: 'NVDA', currency: 'USD', marketValue: 500, costBasis: 400, unrealisedPnl: 100, quantity: 2, averageBuyPrice: 200, price: 250 } as unknown as PortfolioHolding;

  it('is only the cash for an empty book or one currency', () => {
    expect(currencyNotSetLines([])).toEqual(['Your cash is left out until then.']);
    expect(currencyNotSetLines([aud, aud])).toEqual(['Your cash is left out until then.']);
  });

  it('adds the separate-totals line for a book in two currencies', () => {
    expect(currencyNotSetLines([aud, usd])).toEqual(['Your cash is left out until then.', 'Each currency in your book keeps its own total, and none is added to another.']);
  });

  it('keeps the setup link for separate totals without warning about cash the reader never entered', () => {
    const { rerender, container } = render(<CurrencyNotSet holdings={[aud, usd]} hasCash={false} />);
    expect(screen.getByText(/keeps its own total/)).toBeTruthy();
    expect(screen.queryByText(/cash is left out/i)).toBeNull();
    expect(screen.getByRole('link', { name: 'Set it in Your money' }).getAttribute('href')).toBe(CURRENCY_SETUP_HREF);
    rerender(<CurrencyNotSet holdings={[usd]} hasCash={false} />);
    expect(container.textContent).toBe('');
    rerender(<CurrencyNotSet holdings={[usd]} hasCash />);
    expect(screen.getByText('Your cash is left out until then.')).toBeTruthy();
  });

  it('draws each line on its own, and a screen with its own words keeps them', () => {
    render(<CurrencyNotSet holdings={[aud, usd]} />);
    expect(screen.getByText('Your cash is left out until then.')).toBeTruthy();
    cleanup();
    render(<CurrencyNotSet leftOut="Your cash is left out of the plan until then." holdings={[aud, usd]} />);
    expect(screen.getByText('Your cash is left out of the plan until then.')).toBeTruthy();
    expect(screen.queryByText(/keeps its own total/)).toBeNull();
  });
});
