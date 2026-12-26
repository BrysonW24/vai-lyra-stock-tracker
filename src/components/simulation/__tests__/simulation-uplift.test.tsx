// @vitest-environment jsdom
/**
 * The Practice: Simulation Lab mockup: the drawn four boxes first and the other eight behind More, the two
 * results a reader looks for largest, three outcome rows, the rest as rows that open in place, and a box
 * that shows a price as typed.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { demoDashboardData } from '@/lib/demo-data';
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
/** The Three outcomes rows: [name, value, the price it ends at]. */
const outcomes = () => [...screen.getByRole('region', { name: 'Three outcomes' }).querySelectorAll('li')].map((li) => {
  const parts = li.querySelectorAll('span span');
  return [parts[0]?.textContent, parts[1]?.textContent, li.firstElementChild?.children[1]?.textContent];
});
const setUp = () => {
  render(<SimulationLab portfolio={[]} signals={[]} />);
  type('Trade amount', '1000');
  type('Entry price', '50');
  type('Stop loss %', '10');
  type('Target %', '20');
};

describe('Simulation Lab uplift', () => {
  it('keeps eight boxes behind More, and More opens them in place', () => {
    setUp();
    const more = screen.getByRole('button', { name: 'More' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    // "More" is one short word: the box keeps a 44px tap both ways.
    expect(more.className).toContain('min-h-11');
    expect(more.className).toContain('min-w-11');
    const hidden = document.getElementById('simulation-more');
    expect(hidden?.className).toBe('hidden');
    // As drawn: Ticker, Cash, Stop loss % and Target % first. Entry price and Trade amount are not drawn and lead the rest.
    for (const label of ['Entry price', 'Trade amount', 'Holding days', 'Bull move %', 'Bear move %', 'Monthly target %', 'Months', 'Win rate %']) {
      expect(hidden?.contains(screen.getByLabelText(label))).toBe(true);
    }
    for (const label of ['Ticker', 'Cash', 'Stop loss %', 'Target %']) {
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
    // Whole dollars with the sign, as drawn ("+$400", "-$160"); the stop and target prices are under Position size.
    // $200 and $100 on the price, and $11.20 to buy and sell.
    expect(target?.textContent).toBe('If it hits the target+US$1893.8% of cash');
    expect(stop?.textContent).toBe('If it hits the stop-US$1112.2% of cash');
  });

  it("says a price Lyra filled in is Yahoo Finance's, with its close, until the reader types over it", () => {
    const amd = { ...demoDashboardData.signals.find((signal) => signal.symbol === 'AMD')!, sample: false, close: 50, priceDay: '2026-12-11', priceFinal: true, lastUpdated: '2026-12-11T21:30:00Z' };
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T02:00:00Z'));
    try {
      render(<SimulationLab portfolio={[]} signals={[amd]} />);
      type('Ticker', 'AMD');
      type('Trade amount', '1000');
      type('Entry price', '50');
      const line = () => document.body.textContent?.replace(/\u00a0/g, ' ');
      expect(line()).toContain("Worked out from what you typed and Yahoo Finance's AMD price, Fri 11 Dec close. Not a forecast.");
      type('Entry price', '51');
      expect(line()).toContain('Worked out from what you typed. Not a forecast.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says Example numbers only until a starting value is changed', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    expect(screen.getByText('Example numbers')).toBeTruthy();
    type('Stop loss %', '9');
    expect(screen.queryByText('Example numbers')).toBeNull();
  });

  it('says how each scenario ends in words, and puts the rest in rows that open', () => {
    setUp();
    // Stop 10% and target 20%: the +20% row is at the target, the -15% row is past the stop (not "at" it),
    // and the base row, reaching neither, says nothing more.
    expect(outcomes()).toEqual([
      ['Bull · +20%', '+US$189 at the target', 'US$60.00'],
      ['Base · 0%', '-US$11', 'US$50.00'],
      ['Bear · -15%', '-US$161 if held past the stop', 'US$42.50'],
    ]);
    expect(document.querySelector('table')).toBeNull();
    // Each row's figure sits under its name, outside the clamped summary. Compounding has none, as drawn.
    const rows = [...document.querySelectorAll('details')].map((row) => [row.querySelector('summary')?.textContent, row.parentElement?.querySelector(':scope > div')?.textContent ?? null]);
    expect(rows).toEqual([
      ['Position size', '20 shares · 20% of cash'],
      // $111.20 lost against $188.80 made: 111.2 / 300.
      ['Win rate needed', '37% to break even'],
      ['Compounding over months', null],
    ]);
    // 5,000 at 2.5% a month for 12 months is 5,000 x 1.025^12 ($6,724.44), not 13 months of growth ($6,892).
    const compounding = [...document.querySelectorAll('details')][2];
    expect([...compounding.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['StartUS$5,000', 'After 12 months at 2.5% a monthUS$6,724']);
    expect(screen.getByText(/Worked out from what you typed\. Not a forecast\./)).toBeTruthy();
  });

  it('uses a number as it is typed, and shows what a box takes only while the number does not fit', () => {
    render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 432.2000005449219 }] as never} />);
    const entry = screen.getByLabelText('Entry price') as HTMLInputElement;
    expect(entry.value).toBe('432.2');
    const hint = document.getElementById(entry.getAttribute('aria-describedby') ?? '');
    expect(hint?.className).toBe('sr-only');
    // A number that fits applies at once: no "Results still use" while the reader is still in the box.
    fireEvent.change(entry, { target: { value: '43' } });
    expect(hint?.className).toBe('sr-only');
    expect(hint?.textContent).not.toContain('Results still use');
    fireEvent.change(entry, { target: { value: '43x' } });
    expect(hint?.className).toBe('text-xs text-negative');
    expect(hint?.textContent).toContain('Results still use 43.');
  });

  it('works the win rate out from this trade: $2,000 at a 6% stop and 14% target needs 34% after costs', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Trade amount', '2000');
    type('Entry price', '50');
    type('Stop loss %', '6');
    type('Target %', '14');
    const row = [...document.querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent === 'Win rate needed');
    expect(row?.nextElementSibling?.textContent).toBe('34% to break even');
    expect(row?.textContent).toContain('At the target');
    expect(row?.textContent).toContain('At the stop');
    expect(row?.textContent).not.toContain('scenario');
  });

  it('gives no win rate, not 50%, with no stop or no target', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Trade amount', '2000');
    type('Entry price', '50');
    type('Stop loss %', '0');
    const row = [...document.querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent === 'Win rate needed');
    expect(row?.nextElementSibling?.textContent).toBe('Needs a stop and a target');
    expect(row?.nextElementSibling?.textContent).not.toContain('50');
  });

  it('shows no reward to risk with no stop, and says the costs use up a target too small to cover them', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Trade amount', '2000');
    type('Entry price', '50');
    type('Target %', '14');
    type('Stop loss %', '0');
    const ratio = () => screen.getByText('R:R ratio', { selector: 'p' }).nextElementSibling?.textContent;
    expect(ratio()).toBe('n/a');
    // The $16.40 of costs is not what the stop would lose: there is no stop.
    const tile = (label: string) => screen.getByText(label).parentElement?.textContent;
    expect(tile('If it hits the stop')).toBe('If it hits the stopn/aNo stop set');
    expect(tile('If it hits the target')).toContain('+US$264');
    // $16.40 to buy and sell against the $10 a 0.5% target makes.
    type('Stop loss %', '6');
    type('Target %', '0.5');
    expect(ratio()).toBe('n/a');
    const row = [...document.querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent === 'Win rate needed');
    expect(row?.nextElementSibling?.textContent).toBe('Costs use up the target');
    expect(row?.textContent).toContain('The cost to buy and sell uses up all this target makes, so even a win makes no money.');
    expect(row?.textContent).not.toContain('Enter a stop loss');
  });

  it('says "at" the target or stop only where the move is the trade\'s, else past or between', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Trade amount', '2000');
    type('Entry price', '50');
    type('Stop loss %', '6');
    type('Target %', '14');
    // The scenario rows are +20% and -15%: both go past the 14% target and the 6% stop.
    expect(outcomes().map(([, value]) => value)).toEqual(['+US$384 if held past the target', '-US$16', '-US$316 if held past the stop']);
    type('Target %', '20');
    expect(outcomes()[0]?.[1]).toBe('+US$384 at the target');
  });

  it('moves how an outcome ends to its price line when a figure is long, so the name keeps its width at 320', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Trade amount', '2500000');
    type('Entry price', '50');
    expect(outcomes()).toEqual([
      ['Bull · +20%', '+US$482,000', 'US$60.00 if held past the target'],
      ['Base · 0%', '-US$18,000', 'US$50.00'],
      ['Bear · -15%', '-US$393,000', 'US$42.50 if held past the stop'],
    ]);
  });

});
