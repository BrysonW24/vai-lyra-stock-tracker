// @vitest-environment jsdom
/**
 * The Practice: Simulation Lab mockup: five boxes first and the other seven behind More, the two results
 * a reader looks for largest, the rest as rows that open in place, and a box that shows a price as typed.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});

beforeEach(installMemoryStorage);
afterEach(cleanup);

const type = (label: string, next: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value: next } });
  fireEvent.blur(input);
};
const setUp = () => {
  render(<SimulationLab portfolio={[]} signals={[]} />);
  type('Trade amount (USD)', '1000');
  type('Entry price (USD)', '50');
  type('Stop loss (%)', '10');
  type('Target profit (%)', '20');
};

describe('Simulation Lab uplift', () => {
  it('keeps seven boxes behind More, and More opens them in place', () => {
    setUp();
    const more = screen.getByRole('button', { name: 'More' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    // "More" is one short word: the box keeps a 44px tap both ways.
    expect(more.className).toContain('min-h-11');
    expect(more.className).toContain('min-w-11');
    const hidden = document.getElementById('simulation-more');
    expect(hidden?.className).toBe('hidden');
    for (const label of ['Available cash', 'Holding period (days)', 'Bull move (%)', 'Bear move (%)', 'Monthly target (%)', 'Number of months', 'Assumed win rate (%)']) {
      expect(hidden?.contains(screen.getByLabelText(label))).toBe(true);
    }
    for (const label of ['Ticker', 'Entry price (USD)', 'Trade amount (USD)', 'Stop loss (%)', 'Target profit (%)']) {
      expect(hidden?.contains(screen.getByLabelText(label))).toBe(false);
    }
    // The measured win rate note sits with the win rate box, behind More.
    expect(screen.getByRole('note').className).toContain('hidden');
    fireEvent.click(more);
    expect(screen.getByRole('button', { name: 'Less' }).getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('simulation-more')?.className).not.toContain('hidden');
    expect(screen.getByRole('note').className).not.toContain('hidden');
  });

  it('leads with what the trade makes at its target and loses at its stop', () => {
    setUp();
    const target = screen.getByText('If it hits the target').parentElement;
    const stop = screen.getByText('If it hits the stop').parentElement;
    expect(target?.textContent).toBe('If it hits the target$200.00at $60.004.0% of cash');
    expect(stop?.textContent).toBe('If it hits the stop-$100.00at $45.002.0% of cash');
  });

  it('says Example numbers only until a starting value is changed', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    expect(screen.getByText('Example numbers')).toBeTruthy();
    type('Stop loss (%)', '9');
    expect(screen.queryByText('Example numbers')).toBeNull();
  });

  it('says how each scenario ends in words, and puts the rest in rows that open', () => {
    setUp();
    const ends = [...screen.getByRole('table').querySelectorAll('tbody tr')].map((row) => row.lastElementChild?.textContent);
    expect(ends).toEqual(['at the target', 'neither', 'at the stop']);
    // Each row's figure sits under its name, outside the clamped summary.
    const rows = [...document.querySelectorAll('details')].map((row) => [row.querySelector('summary')?.textContent, row.nextElementSibling?.textContent]);
    expect(rows).toEqual([
      ['Position size', '20.00 shares · 20.0% of cash'],
      ['Win rate needed', '43% to break even'],
      // 5,000 at 2.5% a month for 12 months is 5,000 x 1.025^12, not 13 months of growth.
      ['Compounding over months', '$6,724.44 after 12 months'],
    ]);
    expect(screen.getByText(/Worked out from what you typed\. Not a forecast\./)).toBeTruthy();
  });

  it('shows what a box takes only while typing in it, and a price as a person would type it', () => {
    render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 432.2000005449219 }] as never} />);
    const entry = screen.getByLabelText('Entry price (USD)') as HTMLInputElement;
    expect(entry.value).toBe('432.2');
    const hint = document.getElementById(entry.getAttribute('aria-describedby') ?? '');
    expect(hint?.className).toBe('sr-only');
    fireEvent.change(entry, { target: { value: '43' } });
    expect(hint?.className).toBe('text-xs text-ink-3');
    expect(hint?.textContent).toContain('Results still use 432.2.');
  });
});
