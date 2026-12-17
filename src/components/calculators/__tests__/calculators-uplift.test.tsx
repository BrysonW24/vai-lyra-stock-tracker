// @vitest-environment jsdom
/**
 * The Practice: Calculators mockup: the six calculators as a list that says what each works out; one
 * opens on its own step at the same address, with Back to the list; the answer has no panel headings
 * or subtitle, and the one line at the foot says it is an estimate.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { CalculatorsView } from '../CalculatorsView';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', window.location.href);
});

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
    expect(screen.getByText('An estimate from what you typed, not advice.')).toBeTruthy();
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

  it('says under every answer, inside its panel, that it is an estimate and not advice', () => {
    render(<CalculatorsView />);
    for (const [name] of SIX) {
      if (screen.queryByRole('button', { name: 'Back' })) fireEvent.popState(window, { state: null });
      fireEvent.click(screen.getByRole('button', { name }));
      const lines = screen.getAllByText('An estimate from what you typed, not advice.');
      expect(lines, name).toHaveLength(1);
      // In the answer's own panel, after the answer.
      expect(lines[0].closest('.terminal-panel')?.querySelector('.font-mono'), name).toBeTruthy();
    }
    // No answer, no estimate line: a wrong figure holds both back.
    fireEvent.change(screen.getByLabelText('Entry Price'), { target: { value: '' } });
    expect(screen.queryByText('An estimate from what you typed, not advice.')).toBeNull();
  });

  it('after a reload that left a calculator in the history entry, opens on the list and Back from the next one returns to it', async () => {
    window.history.replaceState({ __NA: true, calculator: 'position' }, '', window.location.href);
    render(<CalculatorsView />);
    // The stale calculator is cleared from the entry, and Next's own state is kept.
    expect(window.history.state).toEqual({ __NA: true });
    expect(screen.getByRole('list', { name: 'The six calculators' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dividends' }));
    expect(window.history.state).toEqual({ __NA: true, calculator: 'dividends' });
    window.history.back();
    await waitFor(() => expect(screen.getByRole('list', { name: 'The six calculators' })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Calculators');
  });

  it('a page restored from the back/forward cache shows the step its entry names', () => {
    render(<CalculatorsView />);
    const restore = (state: object | null, persisted = true) => {
      window.history.replaceState(state, '', window.location.href);
      const shown = new Event('pageshow');
      Object.defineProperty(shown, 'persisted', { value: persisted });
      act(() => {
        window.dispatchEvent(shown);
      });
    };
    restore({ __NA: true, calculator: 'dca' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Dollar-cost averaging');
    // A fresh load (not from the cache) leaves the screen alone.
    restore({ __NA: true }, false);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Dollar-cost averaging');
    restore({ __NA: true });
    expect(screen.getByRole('list', { name: 'The six calculators' })).toBeTruthy();
  });

  it('inside a calculator says it once: the not-advice line, then only the How it works link', () => {
    render(<CalculatorsView />);
    fireEvent.click(screen.getByRole('button', { name: 'Position size' }));
    expect(screen.getAllByText(/An estimate from what you typed/)).toHaveLength(1);
    const how = screen.getByRole('link', { name: 'How it works' });
    expect(how.getAttribute('href')).toBe('/account/how-it-works');
    expect(how.parentElement?.textContent).toBe('How it works');
    // The list keeps its own source line.
    fireEvent.popState(window, { state: null });
    expect(screen.getByText(/Estimates from what you type\./)).toBeTruthy();
  });

  it('ends the Trade Plan callout in the kit chevron, not a typed arrow', () => {
    render(<CalculatorsView />);
    fireEvent.click(screen.getByRole('button', { name: 'Position size' }));
    const callout = screen.getByRole('link', { name: /Take this to the Trade Plan/ });
    expect(callout.textContent).not.toContain('->');
    expect(callout.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  });
});
