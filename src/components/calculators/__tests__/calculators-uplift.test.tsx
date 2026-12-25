// @vitest-environment jsdom
/**
 * The Practice: Calculators mockup: the six calculators as a list that says what each works out; one
 * opens on its own step at the same address, with Back to the list; the answer is the largest thing under
 * the boxes, with no panel headings or subtitle, and the one line at the foot says it is an estimate.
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

/** A row is a button named by its name and what it works out. "Rule of 72" keeps together with no-break spaces: read them as spaces. */
const open = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name.replace(/ /g, '\\s')}`) }));

describe('Calculators uplift', () => {
  it('opens on the list of six, each saying what it works out, with no calculator drawn yet', () => {
    render(<CalculatorsView />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Calculators');
    const rows = within(screen.getByRole('list', { name: 'The six calculators' })).getAllByRole('button');
    expect(rows.map((row) => row.textContent?.replace(/\s/g, ' '))).toEqual(SIX.map(([name, says]) => `${name}${says}`));
    for (const row of rows) {
      expect(row.className).toContain('min-h-[52px]');
      // A tile before the name and the arrow after it, both decoration.
      const icons = [...row.querySelectorAll('svg')];
      expect(icons.length).toBe(2);
      for (const icon of icons) expect(icon.closest('[aria-hidden="true"]')).toBeTruthy();
    }
    expect(document.querySelectorAll('input').length).toBe(0);
    expect(screen.getByText(/Estimates from what you type\./)).toBeTruthy();
  });

  it('opens a calculator on its own step at the same address, and Back returns to the list', async () => {
    const before = window.location.href;
    render(<CalculatorsView />);
    open('Position size');
    expect(window.location.href).toBe(before);
    expect(window.history.state?.calculator).toBe('position');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Position size');
    expect(screen.queryByRole('list', { name: 'The six calculators' })).toBeNull();
    expect(screen.getByText(/^An estimate from what you typed, not advice\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Calculators' }));
    await waitFor(() => expect(screen.getByRole('list', { name: 'The six calculators' })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Calculators');
  });

  it('draws no subtitle, panel heading or "Estimates only" line on any calculator', () => {
    render(<CalculatorsView />);
    for (const [name] of SIX) {
      if (screen.queryByRole('button', { name: 'Back to Calculators' })) fireEvent.popState(window, { state: null });
      open(name);
      const text = document.body.textContent ?? '';
      for (const gone of ['Estimates only', 'Projection', 'Position Details', 'DCA Summary', 'Trade Analysis', 'Project investment growth', 'Risk-based position calculator']) {
        expect(text, `${name}: ${gone}`).not.toContain(gone);
      }
    }
  });

  it('keeps the Rule of 72 and breakeven explanations one tap away, each named by what it explains', () => {
    render(<CalculatorsView />);
    open('Growth rate and Rule of 72');
    let how = screen.getByText('How the Rule of 72 works').closest('details') as HTMLDetailsElement;
    expect(how.open).toBe(false);
    expect(how.textContent).toContain('Dividing 72 by the yearly growth rate');
    expect(how.querySelectorAll('p').length).toBe(2);
    fireEvent.popState(window, { state: null });
    open('Profit target');
    how = screen.getByText('How breaking even works').closest('details') as HTMLDetailsElement;
    expect(how.open).toBe(false);
    expect(how.textContent).toMatch(/you break even\./);
  });

  it('says once under every answer that it is an estimate and not advice, with the link to How it works', () => {
    render(<CalculatorsView />);
    for (const [name] of SIX) {
      if (screen.queryByRole('button', { name: 'Back to Calculators' })) fireEvent.popState(window, { state: null });
      open(name);
      const lines = screen.getAllByText(/^An estimate from what you typed, not advice\./);
      expect(lines, name).toHaveLength(1);
      // After the answer, in the same column.
      expect(screen.getByRole('region', { name: 'Answer' }).compareDocumentPosition(lines[0]) & Node.DOCUMENT_POSITION_FOLLOWING, name).toBeTruthy();
      expect(within(lines[0]).getByRole('link', { name: 'How it works' }).getAttribute('href'), name).toBe('/account/how-it-works');
    }
    // No answer, no estimate line: a wrong figure holds both back.
    fireEvent.change(screen.getByLabelText('Entry price'), { target: { value: '' } });
    expect(screen.queryByText(/An estimate from what you typed/)).toBeNull();
  });

  it('after a reload that left a calculator in the history entry, opens on the list and Back from the next one returns to it', async () => {
    window.history.replaceState({ __NA: true, calculator: 'position' }, '', window.location.href);
    render(<CalculatorsView />);
    // The stale calculator is cleared from the entry, and Next's own state is kept.
    expect(window.history.state).toEqual({ __NA: true });
    expect(screen.getByRole('list', { name: 'The six calculators' })).toBeTruthy();
    open('Dividends');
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

  it('keeps the list its own source line, with How it works', () => {
    render(<CalculatorsView />);
    expect(within(screen.getByText(/Estimates from what you type\./)).getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works');
  });

  it('draws what is wrong as one line across the form, under every box, with the box marked', () => {
    render(<CalculatorsView />);
    open('Position size');
    const stop = screen.getByLabelText('Stop price');
    fireEvent.change(stop, { target: { value: '100' } });
    const line = screen.getByRole('alert');
    expect(line.textContent).toBe('Entry and stop are the same, so there is no risk to size. Enter a stop below the entry.');
    expect(line.className).toContain('col-span-full');
    expect(line.className).toContain('order-last');
    expect(stop.getAttribute('aria-invalid')).toBe('true');
    expect(stop.getAttribute('aria-describedby')).toBe(line.id);
    expect(screen.getByRole('status').textContent).toBe('Fix the marked box to see the answer.');
  });

  it('takes the size to a trade plan with the page\'s one main button', () => {
    render(<CalculatorsView />);
    open('Position size');
    // What the plan then shows is followed in plan/__tests__/calculator-to-plan.test.tsx.
    expect(screen.getByRole('link', { name: 'Take this to a trade plan' }).getAttribute('href')).toMatch(/^\/plan\b/);
  });
});
