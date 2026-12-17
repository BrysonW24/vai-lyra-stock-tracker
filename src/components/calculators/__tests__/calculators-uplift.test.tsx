// @vitest-environment jsdom
/**
 * The Practice: Calculators mockup: the six calculators as a list that says what each works out; one
 * opens on its own step at the same address, with Back to the list; the answer has no panel headings
 * or subtitle, and the one line at the foot says it is an estimate.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { CalculatorsView } from '../CalculatorsView';

afterEach(cleanup);

const SIX: Array<[string, string]> = [
  ['Compound interest', 'How a balance grows'],
  ['Dividends', 'Income, with or without reinvesting'],
  ['Position size', 'Shares for the risk you set'],
  ['Growth rate and Rule of 72', 'Yearly rate and doubling time'],
  ['Dollar-cost averaging', 'Buying the same amount each period'],
  ['Profit target', 'Risk against reward'],
];

describe('Calculators uplift', () => {
  it('opens on the list of six, each saying what it works out, with no calculator drawn yet', () => {
    render(<CalculatorsView />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Calculators');
    const rows = within(screen.getByRole('list', { name: 'The six calculators' })).getAllByRole('button');
    expect(rows.map((row) => row.textContent)).toEqual(SIX.map(([name, says]) => `${name}${says}`));
    for (const row of rows) expect(row.className).toContain('min-h-14');
    expect(document.querySelectorAll('input').length).toBe(0);
    expect(screen.getByText(/Estimates from what you type\./)).toBeTruthy();
  });

  it('opens a calculator on its own step at the same address, and Back returns to the list', async () => {
    const before = window.location.href;
    render(<CalculatorsView />);
    fireEvent.click(screen.getByRole('button', { name: 'Position size' }));
    expect(window.location.href).toBe(before);
    expect(window.history.state?.calculator).toBe('position');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Position size');
    expect(screen.queryByRole('list', { name: 'The six calculators' })).toBeNull();
    expect(screen.getByText(/An estimate from what you typed\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByRole('list', { name: 'The six calculators' })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Calculators');
  });

  it('draws no subtitle, panel heading or "Estimates only" line on any calculator', () => {
    render(<CalculatorsView />);
    for (const [name] of SIX) {
      if (screen.queryByRole('button', { name: 'Back' })) fireEvent.popState(window, { state: null });
      fireEvent.click(screen.getByRole('button', { name }));
      const text = document.body.textContent ?? '';
      for (const gone of ['Estimates only', 'Projection', 'Position Details', 'DCA Summary', 'Trade Analysis', 'Project investment growth', 'Risk-based position calculator']) {
        expect(text, `${name}: ${gone}`).not.toContain(gone);
      }
    }
  });

  it('keeps the Rule of 72 and breakeven explanations one tap behind How it works', () => {
    render(<CalculatorsView />);
    fireEvent.click(screen.getByRole('button', { name: 'Growth rate and Rule of 72' }));
    let how = screen.getByText('How it works', { selector: 'summary' }).closest('details') as HTMLDetailsElement;
    expect(how.open).toBe(false);
    expect(how.textContent).toContain('Dividing 72 by the yearly growth rate');
    expect(how.querySelectorAll('p').length).toBe(2);
    fireEvent.popState(window, { state: null });
    fireEvent.click(screen.getByRole('button', { name: 'Profit target' }));
    how = screen.getByText('How it works', { selector: 'summary' }).closest('details') as HTMLDetailsElement;
    expect(how.open).toBe(false);
    expect(how.textContent).toMatch(/you break even\./);
  });
});
