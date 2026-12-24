// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { CalculatorsView } from '../CalculatorsView';

/**
 * Every calculator once showed the answer for the PREVIOUS input, and nothing until something moved.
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

/** The answer: its label, the large figure, then the line under it, as one run of text. */
const answer = () => screen.getByRole('region', { name: 'Answer' }).textContent;
/** The value on a row under the answer. */
const row = (name: string) => screen.getByText(name).closest('li')?.textContent?.replace(name, '');
const partShares = () => screen.getByRole('switch', { name: 'Show part shares' });
// The list of six comes first and a calculator opens on its own step: go back to the list, then open one.
const open = (tab: string) => {
  // A browser Back lands as a popstate on the list's entry (the Back button itself is tested in calculators-uplift).
  if (screen.queryByRole('button', { name: 'Back to Calculators' })) fireEvent.popState(window, { state: null });
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${tab.replace(/ /g, '\\s')}`) }));
};

describe('CalculatorsView', () => {
  it('shows the position size for the risk on screen: 2% of $50,000 is 174 shares inside $1,000', () => {
    render(<CalculatorsView />);
    open('Position size');
    // $5 a share to the stop, and 0.72% of the price each to buy and sell: 500 / 5.72 is 87.4 shares.
    expect(answer()).toBe('Position size87shares$8,700, risking $497.64 with costs.');
    // 0.1% brokerage and 0.26% slip, each way, on $8,700.
    expect(row('Cost to buy and sell')).toContain('$62.64');

    fireEvent.change(screen.getByLabelText('Risk % a trade'), { target: { value: '2' } });

    expect(answer()).toBe('Position size174shares$17,400, risking $995.28 with costs.');
    expect(row('Risk a trade')).toBe('$1,000');
  });

  it('sizes the drawing\'s own example with its costs counted: 8 shares, not the 10 drawn', () => {
    render(<CalculatorsView />);
    open('Position size');
    for (const [label, value] of [['Account', '10000'], ['Risk % a trade', '1'], ['Entry price', '127.50'], ['Stop price', '117.50']]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    // The drawing left costs out: 10 shares lose $112.63. 8 lose $80, $6 brokerage and $5.30 slip.
    expect(answer()).toBe('Position size8shares$1,020, risking $91.30 with costs.');
    expect(row('Risk a trade')).toBe('$100');
    expect(row('Most you could hold')).toBe('78 shares');
  });

  it('shows an answer and every result on each calculator before anything is touched', () => {
    render(<CalculatorsView />);
    const results: Array<[string, RegExp, string[]]> = [
      ['Compound interest', /^Final balance\$106,639You put in \$70,000\. Interest \$36,639\.$/, []],
      ['Dividends', /^Income in year 1\$350\$3,500 over 10 years\.$/, ['Yield on cost', 'Value after 10 years', 'Shares at the end']],
      ['Position size', /^Position size87shares/, ['Risk a trade', 'Cost to buy and sell', 'Most you could hold']],
      ['Growth rate and Rule of 72', /^Growth rate \(CAGR\)14\.9%a year$/, ['Doubling time']],
      ['Dollar-cost averaging', /^Worth now\$12,\d{3}\.\d\d\+\$\d+\.\d\d \(\+\d\.\d%\)You put in \$12,000\.$/, ['Units bought', 'Average cost']],
      ['Profit target', /^Target price\$110\.00\$928 profit at the target after costs\.$/, ['Risk to reward', 'Cost to buy and sell', 'Win rate to break even']],
    ];
    for (const [tab, figure, rows] of results) {
      open(tab);
      expect(answer(), tab).toMatch(figure);
      for (const name of rows) expect(row(name), `${tab}: ${name}`).toMatch(/\d/);
    }
  });

  it('takes the yearly, quarterly or monthly choice into the balance', () => {
    render(<CalculatorsView />);
    open('Compound interest');
    const monthly = answer();
    expect(screen.getByRole('button', { name: 'Monthly' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Yearly' }));
    expect(answer()).not.toBe(monthly);
    expect(answer()).toContain('You put in $70,000.');
  });

  it('adds reinvested dividends to the shares held', () => {
    render(<CalculatorsView />);
    open('Dividends');
    expect(row('Shares at the end')).toBe('200');
    fireEvent.click(screen.getByRole('switch', { name: 'Reinvest dividends' }));
    // 200 shares growing 3.5% a year for ten years.
    expect(Number(row('Shares at the end'))).toBeCloseTo(200 * 1.035 ** 10, 2);
  });

  it('shows calculator percentages to the same one decimal place as the other screens', () => {
    render(<CalculatorsView />);
    open('Dividends');
    expect(row('Yield on cost')).toMatch(/^-?\d+\.\d%$/);
    open('Growth rate and Rule of 72');
    expect(answer()).toContain('14.9%');
    open('Dollar-cost averaging');
    expect(answer()).toMatch(/\([-+]\d+\.\d%\)/);
  });

  it('shows no position size while a price box is empty', () => {
    render(<CalculatorsView />);
    open('Position size');
    fireEvent.change(screen.getByLabelText('Entry price'), { target: { value: '' } });
    expect(screen.queryByRole('region', { name: 'Answer' })).toBeNull();
    expect(screen.getByText('Fix the marked box to see the answer.')).toBeTruthy();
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
    const entry = type('Entry price', '');
    expect(entry.value).toBe('');
    expect(errorOf(entry)).toBe('Enter a price above 0.');
    expect(screen.getByText('Fix the marked box to see the answer.')).toBeTruthy();
  });

  it('does not size a stop above the entry, or one equal to it', () => {
    render(<CalculatorsView />);
    open('Position size');
    const stop = type('Stop price', '150');
    expect(errorOf(stop)).toBe('A stop for a buy sits below the entry. Enter a price under the entry.');
    expect(screen.queryByRole('region', { name: 'Answer' })).toBeNull();
    fireEvent.change(stop, { target: { value: '100' } });
    expect(errorOf(stop)).toBe('Entry and stop are the same, so there is no risk to size. Enter a stop below the entry.');
    fireEvent.change(stop, { target: { value: '95' } });
    expect(stop.getAttribute('aria-invalid')).toBeNull();
    expect(answer()).toContain('Position size87shares');
  });

  it('names each box when more than one is wrong, since their lines sit together under the form', () => {
    render(<CalculatorsView />);
    open('Position size');
    const entry = type('Entry price', '');
    expect(errorOf(entry)).toBe('Enter a price above 0.');
    const account = type('Account', '10');
    expect(errorOf(entry)).toBe('Entry price: Enter a price above 0.');
    expect(errorOf(account)).toBe('Account: Enter a figure between $1,000 and $100,000,000.');
  });

  it('refuses a negative price and a price of twenty 9s in a sentence', () => {
    render(<CalculatorsView />);
    open('Position size');
    expect(errorOf(type('Entry price', '-50'))).toBe('Enter a price above 0.');
    expect(errorOf(type('Entry price', '9'.repeat(20)))).toBe('That price is too large. Enter a price under 1,000,000.');
    expect(document.body.textContent).not.toContain('100000000000000000000');
  });

  it('shows whole shares, and the fraction only when asked; what is at risk is for the shares shown', () => {
    render(<CalculatorsView />);
    open('Position size');
    type('Stop price', '93');
    // $7 a share to the stop and $0.72 of costs: 500 / 7.72 is 64.7668 shares. 64 lose $448 and $46.08 of costs.
    expect(answer()).toBe('Position size64shares$6,400, risking $494.08 with costs.');
    expect(row('Risk a trade')).toBe('$500');
    fireEvent.click(partShares());
    expect(answer()).toBe('Position size64.7668shares$6,476.68, risking $500 with costs.');
  });

  it('never hides a fraction: 10.0978 shares shows as 10 with the exact figure beside it, then in full', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 0.1% of $61,740 is $61.74 at risk, less $6 of minimum brokerage; $5.52 a share is 10.0978 shares.
    type('Account', '61740');
    type('Risk % a trade', '0.1');
    expect(answer()).toContain('Position size10shares');
    expect(screen.getByText('Rounded down from 10.0978')).toBeTruthy();
    fireEvent.click(partShares());
    expect(answer()).toContain('Position size10.0978shares');
    expect(screen.queryByText(/Rounded down/)).toBeNull();
  });

  it('never hides a fraction: half a share shows as 0 with the exact figure in the sentence, then in full', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 1% of $1,000 is $10 at risk, less $6 of minimum brokerage; $6.44 to the stop and $1.56 of slip is half a share.
    type('Account', '1000');
    type('Entry price', '300');
    type('Stop price', '293.56');
    expect(answer()).toBe('Position size0sharesLess than one whole share fits this risk: the exact figure is 0.5.');
    fireEvent.click(partShares());
    expect(answer()).toBe('Position size0.5shares$150, risking $10 with costs.');
  });

  it('says no share fits when the cost to buy and sell is over the risk on its own', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 0.1% of $1,000 is $1; the brokerage alone is $6.
    type('Account', '1000');
    type('Risk % a trade', '0.1');
    expect(answer()).toBe('Position size0sharesNo share fits: the cost to buy and sell alone is over this risk.');
    fireEvent.click(partShares());
    expect(answer()).toBe('Position size0sharesNo share fits: the cost to buy and sell alone is over this risk.');
  });

  it('says when the size is more than the account can hold, and not when it is exactly the account', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 2% of $10,000 is $200 at risk; $1 a share to the stop and $0.72 of costs is 116 shares, $11,600.
    type('Account', '10000');
    type('Risk % a trade', '2');
    type('Stop price', '99');
    expect(answer()).toBe('Position size116shares$11,600, risking $199.52 with costs.More than the $10,000 account can hold.');
    expect(row('Most you could hold')).toBe('100 shares');
    // 1.72% is $172 at risk: 100 shares, $10,000, the whole account and no more.
    type('Risk % a trade', '1.72');
    expect(answer()).toBe('Position size100shares$10,000, risking $172 with costs.');
  });

  it('checks the shares shown against the account: 3 whole shares fit where 3.3936 do not', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 2.1% of $1,000 is $21 at risk, less $6 of brokerage; $2.86 to the stop and $1.56 of slip is 3.3936 shares.
    type('Account', '1000');
    type('Risk % a trade', '2.1');
    type('Entry price', '300');
    type('Stop price', '297.14');
    expect(answer()).toBe('Position size3shares$900, risking $19.26 with costs.');
    fireEvent.click(partShares());
    expect(answer()).toBe('Position size3.3936shares$1,018.08, risking $21 with costs.More than the $1,000 account can hold.');
  });

  it('says nothing about rounding when the figure is already whole', () => {
    render(<CalculatorsView />);
    open('Position size');
    // 1% of $57,200 is $572; $5.72 a share with costs is 100 shares.
    type('Account', '57200');
    expect(answer()).toContain('Position size100shares');
    expect(screen.queryByText(/exact figure|Rounded down/)).toBeNull();
  });

  it('takes any account size typed, and keeps its cents', () => {
    render(<CalculatorsView />);
    open('Position size');
    type('Account', '123456');
    expect(row('Risk a trade')).toBe('$1,234.56');
  });

  it.each(TABS)('%s: every figure is a labelled box, two across, with no slider', (tab) => {
    render(<CalculatorsView />);
    open(tab);
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input')];
    expect(boxes.length).toBeGreaterThanOrEqual(3);
    for (const box of boxes) {
      expect(box.type, box.id).toBe('number');
      expect(box.labels?.length, box.id).toBe(1);
      expect(box.className, box.id).toContain('h-11');
      expect(box.parentElement?.parentElement?.className, box.id).toContain('grid-cols-2');
    }
  });

  it('says the range when a typed figure is outside it', () => {
    render(<CalculatorsView />);
    open('Compound interest');
    expect(errorOf(type('Yearly rate %', '250'))).toBe('Enter a figure between 0% and 20%.');
    expect(screen.getByText('Fix the marked box to see the answer.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Answer' })).toBeNull();
  });

  it('keeps a fractional month visible and refuses to round it into DCA purchases', () => {
    render(<CalculatorsView />);
    open('Dollar-cost averaging');
    const months = type('Months', '2.5');
    expect(months.value).toBe('2.5');
    expect(months.getAttribute('inputmode')).toBe('numeric');
    expect(errorOf(months)).toBe('Enter a whole number.');
    expect(screen.getByText('Fix the marked box to see the answer.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Answer' })).toBeNull();

    fireEvent.change(months, { target: { value: '3' } });
    expect(errorOf(months)).toBeNull();
    expect(answer()).toContain('You put in $3,000.');
  });

  it('refuses part of a year where the sums run a whole year at a time', () => {
    render(<CalculatorsView />);
    for (const tab of ['Compound interest', 'Dividends']) {
      open(tab);
      expect(errorOf(type('Years', '2.5'))).toBe('Enter a whole number.');
      expect(screen.queryByRole('region', { name: 'Answer' })).toBeNull();
    }
    // A growth rate can be worked out over any stretch of time.
    open('Growth rate and Rule of 72');
    expect(errorOf(type('Years', '2.5'))).toBeNull();
    expect(answer()).toContain('a year');
  });
});
