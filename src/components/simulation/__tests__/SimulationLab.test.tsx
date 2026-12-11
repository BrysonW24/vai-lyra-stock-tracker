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
  it('sizes $1,000 at $50 with a 10% stop and 20% target as 20 shares, $100 risk for $200', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} />);
    type('Trade amount (USD)', '1000');
    type('Entry price (USD)', '50');
    type('Stop loss (%)', '10');
    type('Target profit (%)', '20');

    expect(value('Shares')).toBe('20.00');
    expect(value('Stop price')).toBe('$45.00');
    expect(value('Target price')).toBe('$60.00');
    expect(value('Risk (USD)')).toBe('$100.00');
    expect(value('Reward (USD)')).toBe('$200.00');
    expect(value('R:R ratio')).toBe('2.00');
  });

  it('keeps invalid numeric drafts visible and uses only accepted values', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} />);
    type('Entry price (USD)', '50.25');
    const original = value('Shares');
    for (const draft of ['', '-', '-1', '50.']) {
      type('Entry price (USD)', draft);
      const input = screen.getByLabelText('Entry price (USD)') as HTMLInputElement;
      expect(input.value).toBe(draft);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(value('Shares')).toBe(original);
    }
    type('Number of months', '1.5');
    const months = screen.getByLabelText('Number of months') as HTMLInputElement;
    expect(months.value).toBe('1.5');
    expect(months.inputMode).toBe('numeric');
    expect(months.getAttribute('aria-invalid')).toBe('true');
    type('Assumed win rate (%)', '101');
    expect(screen.getByRole('note').textContent).toContain('55%');
    type('Assumed win rate (%)', '45.25');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('shows no sizing or outcomes while the ticker is empty', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} />);
    type('Ticker', '');
    expect(screen.getByText(/Enter a ticker and a positive USD entry price/)).toBeTruthy();
    expect(screen.queryByText('Position sizing')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('seeds no example trade on Solo with no holdings, and says it does not convert currencies', () => {
    render(<SimulationLab portfolio={portfolio} signals={signals} soloMode />);
    expect((screen.getByLabelText('Ticker') as HTMLInputElement).value).toBe('');
    expect(screen.getByText(/does not convert\s+currencies/)).toBeTruthy();
    expect(screen.queryByText('Position sizing')).toBeNull();
  });
});
