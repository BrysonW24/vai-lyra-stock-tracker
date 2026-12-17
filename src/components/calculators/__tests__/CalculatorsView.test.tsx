// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { CalculatorsView } from '../CalculatorsView';

/**
 * Every calculator once showed the answer for the PREVIOUS input, and nothing until a slider moved.
 * These pin the answer on screen to the inputs on screen.
 */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const answer = (label: string) => screen.getByText(label, { selector: 'p' }).nextElementSibling?.textContent;
// The list of six comes first and a calculator opens on its own step: go back to the list, then open one.
const open = (tab: string) => {
  // A browser Back lands as a popstate on the list's entry (the Back button itself is tested in calculators-uplift).
  if (screen.queryByRole('button', { name: 'Back' })) fireEvent.popState(window, { state: null });
  fireEvent.click(screen.getByRole('button', { name: tab }));
};

describe('CalculatorsView', () => {
  it('shows the position size for the risk on screen: 2% of $50,000 is 200 shares and $1,000', () => {
    render(<CalculatorsView />);
    open('Position size');
    expect(answer('Shares')).toBe('100');

    fireEvent.change(screen.getByLabelText('Risk % per Trade'), { target: { value: '2' } });

    expect(answer('Shares')).toBe('200');
    expect(answer('Risk $ per Trade')).toContain('1,000');
  });

  it('shows an answer on every tab before anything is touched', () => {
    render(<CalculatorsView />);
    open('Compound interest');
    expect(screen.getByText('Final Balance')).toBeTruthy();
    for (const [tab, result] of [
      ['Dividends', 'Year 1 Income'],
      ['Position size', 'Shares'],
      ['Growth rate and Rule of 72', 'Doubling Time'],
      ['Dollar-cost averaging', 'Total Units'],
      ['Profit target', 'Target Price'],
    ]) {
      open(tab);
      expect(screen.getByText(result, { selector: 'p' })).toBeTruthy();
    }
  });

  it('shows calculator percentages to the same one decimal place as the other screens', () => {
    render(<CalculatorsView />);
    open('Dividends');
    expect(answer('Yield on Cost')).toMatch(/^-?\d+\.\d%$/);
    open('Growth rate and Rule of 72');
    expect(answer('CAGR')).toBe('14.9%');
    open('Dollar-cost averaging');
    expect(answer('Gain/Loss')).toMatch(/[-+]\d+\.\d%$/);
  });

  it('shows no position size while a price box is empty', () => {
    render(<CalculatorsView />);
    open('Position size');
    fireEvent.change(screen.getByLabelText('Entry Price'), { target: { value: '' } });
    expect(screen.queryByText('Shares', { selector: 'p' })).toBeNull();
    expect(screen.getByText('Fix the marked box to see the answer')).toBeTruthy();
  });
});

/** Board row 460: the calculators say what is wrong, keep a panel where the answer goes, and take a typed figure. */
describe('CalculatorsView, what a wrong figure gets', () => {
  const TABS = ['Compound interest', 'Dividends', 'Position size', 'Growth rate and Rule of 72', 'Dollar-cost averaging', 'Profit target'];
  const errorOf = (field: HTMLElement) => {
    const id = field.getAttribute('aria-describedby');
    return id ? document.getElementById(id)?.textContent ?? null : null;
  };
  const type = (label: string, value: string) => {
    const field = screen.getByLabelText(label) as HTMLInputElement;
    fireEvent.change(field, { target: { value } });
    return field;
  };

  it('keeps an emptied entry box empty, says what to type, and says why there is no answer', () => {
    render(<CalculatorsView />);
    open('Position size');
    const entry = type('Entry Price', '');
    expect(entry.value).toBe('');
    expect(errorOf(entry)).toBe('Enter a price above 0.');
    expect(screen.getByText('Fix the marked box to see the answer')).toBeTruthy();
  });

  it('does not size a stop above the entry, or one equal to it', () => {
    render(<CalculatorsView />);
    open('Position size');
    const stop = type('Stop Loss Price', '150');
    expect(errorOf(stop)).toBe('A stop for a buy sits below the entry. Enter a price under the entry.');
    expect(screen.queryByText('Shares', { selector: 'p' })).toBeNull();
    fireEvent.change(stop, { target: { value: '100' } });
    expect(errorOf(stop)).toBe('Entry and stop are the same, so there is no risk to size. Enter a stop below the entry.');
    fireEvent.change(stop, { target: { value: '95' } });
    expect(stop.getAttribute('aria-invalid')).toBeNull();
    expect(answer('Shares')).toBe('100');
  });

  it('refuses a negative price and a price of twenty 9s in a sentence', () => {
    render(<CalculatorsView />);
    open('Position size');
    expect(errorOf(type('Entry Price', '-50'))).toBe('Enter a price above 0.');
    expect(errorOf(type('Entry Price', '9'.repeat(20)))).toBe('That price is too large. Enter a price under 1,000,000.');
    expect(document.body.textContent).not.toContain('100000000000000000000');
  });

  it('shows whole shares, and the fraction only when asked', () => {
    render(<CalculatorsView />);
    open('Position size');
    type('Stop Loss Price', '93');
    expect(answer('Shares')).toBe('71');
    expect(answer('Position Size')).toContain('7,100');
    fireEvent.click(screen.getByLabelText('Show part shares'));
    expect(answer('Shares')).toBe('71.4286');
  });

  it('never hides a fraction: 12.345 shares shows as 12 with the exact figure beside it, then in full', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 0.1% of $61,725 is $61.725 at risk; $5 a share between entry and stop is 12.345 shares.
    type('Account Size', '61725');
    type('Risk % per Trade', '0.1');
    expect(answer('Shares')).toBe('12');
    expect(screen.getByText('Rounded down to whole shares. The exact figure is 12.3450.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Show part shares'));
    expect(answer('Shares')).toBe('12.3450');
    expect(screen.queryByText(/Rounded down to whole shares/)).toBeNull();
  });

  it('never hides a fraction: half a share shows as 0 with the exact figure in the sentence, then in full', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 0.1% of $1,000 is $1 at risk; $2 a share between entry and stop is half a share.
    type('Account Size', '1000');
    type('Risk % per Trade', '0.1');
    type('Stop Loss Price', '98');
    expect(answer('Shares')).toBe('0');
    expect(screen.getByText(/Less than one whole share fits this risk: the exact figure is 0\.5000\./)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Show part shares'));
    expect(answer('Shares')).toBe('0.5000');
  });

  it('says nothing about rounding when the figure is already whole', () => {
    render(<CalculatorsView />);
    open('Position size');
    expect(answer('Shares')).toBe('100');
    expect(screen.queryByText(/exact figure/)).toBeNull();
  });

  it('takes a typed account size the slider cannot reach, and lands back on $50,000 with the slider', () => {
    render(<CalculatorsView />);
    open('Position size');
    type('Account Size', '123456');
    expect(answer('Risk $ per Trade')).toContain('1,234.56');
    const slider = screen.getByLabelText('Account Size slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '55000' } });
    fireEvent.change(slider, { target: { value: '50000' } });
    expect((screen.getByLabelText('Account Size') as HTMLInputElement).value).toBe('50000');
    expect(answer('Risk $ per Trade')).toContain('500');
  });

  it.each(TABS)('%s: every figure has a labelled box, and every slider a name and a scale of round stops', (tab) => {
    render(<CalculatorsView />);
    open(tab);
    const sliders = [...document.querySelectorAll<HTMLInputElement>('input[type=range]')];
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input[type=number]')];
    expect(boxes.length).toBeGreaterThanOrEqual(sliders.length);
    expect(boxes.length).toBeGreaterThanOrEqual(3);
    for (const box of boxes) expect(box.labels?.length, box.id).toBe(1);
    for (const slider of sliders) {
      expect(slider.getAttribute('aria-label')).toMatch(/ slider$/);
      const stops = Number(slider.min) / Number(slider.step);
      expect(Math.abs(stops - Math.round(stops)), `${slider.getAttribute('aria-label')} starts at ${slider.min} in steps of ${slider.step}`).toBeLessThan(1e-6);
    }
  });

  it('says the range when a typed figure is outside it', () => {
    render(<CalculatorsView />);
    open('Compound interest');
    expect(errorOf(type('Annual Rate', '250'))).toBe('Enter a figure between 0% and 20%.');
    expect(screen.getByText('Fix the marked box to see the answer')).toBeTruthy();
    expect(screen.queryByText('Final Balance')).toBeNull();
  });

  it('keeps a fractional month visible and refuses to round it into DCA purchases', () => {
    render(<CalculatorsView />);
    open('Dollar-cost averaging');
    const months = type('Periods (months)', '2.5');
    expect(months.value).toBe('2.5');
    expect(months.getAttribute('inputmode')).toBe('numeric');
    expect(errorOf(months)).toBe('Enter a whole number.');
    expect(screen.getByText('Fix the marked box to see the answer')).toBeTruthy();
    expect(screen.queryByText('Total Units', { selector: 'p' })).toBeNull();

    fireEvent.change(months, { target: { value: '3' } });
    expect(errorOf(months)).toBeNull();
    expect(answer('Total Invested')).toContain('3,000');
  });
});
