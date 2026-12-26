// @vitest-environment jsdom
/** The sizing on screen must follow the inputs on screen, and an incomplete plan shows no outcome. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});

const signals: never[] = [];
const portfolio: never[] = [];

beforeEach(installMemoryStorage);
afterEach(cleanup);

const value = (label: string) => screen.getByText(label, { selector: 'p' }).nextElementSibling?.textContent;
const type = (label: string, next: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value: next } });
  fireEvent.blur(input);
};

describe('SimulationLab', () => {
  it('sizes $1,000 at $50 with a 10% stop and 20% target as 20 shares, risking $111.20 for $188.80 once the $11.20 to buy and sell is counted', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} />);
    type('Trade amount', '1000');
    type('Entry price', '50');
    type('Stop loss %', '10');
    type('Target %', '20');

    expect(value('Shares')).toBe('20.00');
    expect(value('Stop price')).toBe('US$45.00');
    expect(value('Target price')).toBe('US$60.00');
    expect(value('Risk (USD)')).toBe('US$111.20');
    expect(value('Reward (USD)')).toBe('US$188.80');
    expect(value('R:R ratio')).toBe('1.70');
    expect(screen.getByText('Every result counts about US$11.20 to buy and sell.')).toBeTruthy();
  });

  it('keeps invalid numeric drafts visible and uses only accepted values', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} />);
    type('Entry price', '50.25');
    const original = value('Shares');
    for (const draft of ['', '-', '-1', '50.']) {
      type('Entry price', draft);
      const input = screen.getByLabelText('Entry price') as HTMLInputElement;
      expect(input.value).toBe(draft);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(value('Shares')).toBe(original);
    }
    type('Months', '1.5');
    const months = screen.getByLabelText('Months') as HTMLInputElement;
    expect(months.value).toBe('1.5');
    expect(months.inputMode).toBe('numeric');
    expect(months.getAttribute('aria-invalid')).toBe('true');
    type('Win rate %', '101');
    expect(screen.getByRole('note').textContent).toContain('55%');
    type('Win rate %', '45.25');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('shows no sizing or outcomes while the ticker is empty', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} />);
    type('Ticker', '');
    expect(screen.getByText(/Enter a ticker and a positive USD entry price/)).toBeTruthy();
    expect(screen.queryByText('Position size')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Three outcomes' })).toBeNull();
  });

  it('seeds no example trade on Solo with no holdings, and says it does not convert currencies', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} soloMode />);
    expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
    expect(screen.getByText(/does not convert\s+currencies/)).toBeTruthy();
    expect(screen.queryByText('Position size')).toBeNull();
  });
});
