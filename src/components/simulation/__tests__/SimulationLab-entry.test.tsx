// @vitest-environment jsdom
/** The signed-in default entry price is the live AMD close, not a frozen 174.22 (audit v3 D36). */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

describe('SimulationLab default entry price', () => {
  it('starts from the live AMD close', () => {
    render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 437.85 }] as never} />);
    expect((screen.getByLabelText('Entry price') as HTMLInputElement).value).toBe('437.85');
  });

  it('leaves the entry blank, not a stale 174.22, when AMD has no signal', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    const value = (screen.getByLabelText('Entry price') as HTMLInputElement).value;
    expect(value).not.toBe('174.22');
    expect(Number(value)).toBe(0);
  });
});

describe('a new ticker', () => {
  const signals = [{ symbol: 'AMD', close: 437.85 }, { symbol: 'NVDA', close: 133.33 }, { symbol: 'BHP.AX', close: 45.1 }] as never;
  const entry = () => (screen.getByLabelText('Entry price') as HTMLInputElement).value;
  const typeTicker = (value: string) => fireEvent.change(screen.getByLabelText('Ticker'), { target: { value } });

  it('brings its own close: NVDA typed over AMD never keeps the AMD price', () => {
    render(<SimulationLab portfolio={[]} signals={signals} />);
    expect(entry()).toBe('437.85');
    for (const typed of ['N', 'NV', 'NVD']) {
      typeTicker(typed);
      expect(entry()).toBe('');
    }
    typeTicker('nvda');
    expect(entry()).toBe('133.33');
  });

  it('asks for the price when the ticker has no close, and shows no results from the old one', () => {
    render(<SimulationLab portfolio={[]} signals={signals} />);
    typeTicker('ZZZZ');
    expect(entry()).toBe('');
    expect(screen.getByRole('button', { name: 'Change Entry price' })).toBeTruthy();
    expect(screen.queryByText('If it hits the target')).toBeNull();
  });

  it('takes a close only in the currency of the amounts here', () => {
    render(<SimulationLab portfolio={[]} signals={signals} baseCurrency="AUD" />);
    typeTicker('BHP.AX');
    expect(entry()).toBe('45.1');
    typeTicker('NVDA');
    expect(entry()).toBe('');
    cleanup();
    // None saved: a price cannot be matched to one.
    render(<SimulationLab portfolio={[]} signals={signals} baseCurrency={null} />);
    typeTicker('NVDA');
    expect(entry()).toBe('');
  });

  it('keeps a typed price while the ticker is the same one', () => {
    render(<SimulationLab portfolio={[]} signals={signals} />);
    fireEvent.change(screen.getByLabelText('Entry price'), { target: { value: '400' } });
    fireEvent.blur(screen.getByLabelText('Entry price'));
    typeTicker('AMD ');
    expect(entry()).toBe('400');
  });
});

describe('what a signed-in reader opens on', () => {
  const signals = [{ symbol: 'AMD', close: 512.84 }, { symbol: 'BHP.AX', close: 45.1 }] as never;
  const holding = (symbol: string, currency: string, currentPrice: number, more = {}) => ({ symbol, currency, currentPrice, quantity: 10, averagePrice: 1, marketValue: currentPrice * 10, ...more });
  const open = (baseCurrency: string | null | undefined, portfolio: unknown[] = []) => {
    cleanup();
    return render(<SimulationLab portfolio={portfolio as never} signals={signals} baseCurrency={baseCurrency} />).container;
  };
  const box = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

  it.each([['AUD', 'A$'], ['NZD', 'NZ$'], ['GBP', '£']])('%s: AMD with no price, the reason and what to enter, and nothing worked out', (currency, sign) => {
    const page = open(currency);
    expect(box('Ticker')).toBe('AMD');
    expect(box('Entry price')).toBe('');
    expect(screen.getByText('AMD is priced in US dollars.').nextElementSibling?.textContent).toBe(`Enter its price in ${sign}.`);
    expect(screen.queryByText('Then the results show.')).toBeNull();
    for (const result of ['If it hits the target', 'If it hits the stop', 'Three outcomes', 'Position size', 'Win rate needed']) {
      expect(screen.queryByText(result), result).toBeNull();
    }
    expect(page.textContent).not.toContain('512.84');
    // Their own price, and it works out in their currency.
    fireEvent.change(screen.getByLabelText('Entry price'), { target: { value: '780' } });
    expect(screen.queryByText(/is priced in/)).toBeNull();
    expect(screen.getByText('If it hits the target').parentElement?.textContent).toContain(`+${sign}244`); // $280 less $16.40 to buy and sell and $20 of currency cost
  });

  it('USD: AMD at its close, as before', () => {
    open('USD');
    expect(box('Entry price')).toBe('512.84');
    expect(screen.getByText('If it hits the target')).toBeTruthy();
    expect(screen.queryByText(/is priced in/)).toBeNull();
  });

  it('with no currency saved, does not read the US price as theirs', () => {
    open(null);
    expect(box('Entry price')).toBe('');
    expect(screen.getByText('AMD is priced in US dollars.').nextElementSibling?.textContent).toBe('Enter its price in your currency.');
  });

  it('keeps the example tour on AMD at its close when nobody is signed in', () => {
    open(undefined, [holding('BHP.AX', 'AUD', 45.1)]);
    expect([box('Ticker'), box('Entry price')]).toEqual(['AMD', '512.84']);
  });

  it('opens on a name they hold in their own currency, at its own price', () => {
    const nvda = holding('NVDA', 'USD', 141.22);
    // Scanned, so its close; then one Lyra only has a quote for.
    open('AUD', [nvda, holding('BHP.AX', 'AUD', 44)]);
    expect([box('Ticker'), box('Entry price')]).toEqual(['BHP.AX', '45.1']);
    expect(screen.getByText('If it hits the target')).toBeTruthy();
    open('NZD', [nvda, holding('AIR.NZ', 'NZD', 0.61)]);
    expect([box('Ticker'), box('Entry price')]).toEqual(['AIR.NZ', '0.61']);
    open('USD', [holding('BHP.AX', 'AUD', 44), nvda]);
    expect([box('Ticker'), box('Entry price')]).toEqual(['NVDA', '141.22']);
  });

  it('passes over a holding with no price, or in another currency', () => {
    open('AUD', [holding('NVDA', 'USD', 141.22), holding('ABC.AX', 'AUD', Number.NaN), holding('XYZ.AX', 'AUD', 3, { retired: true })]);
    expect([box('Ticker'), box('Entry price')]).toEqual(['AMD', '']);
  });

  it('says the same for any name it knows, and claims nothing about one it does not', () => {
    open('USD');
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP.AX' } });
    expect(screen.getByText('BHP.AX is priced in Australian dollars.').nextElementSibling?.textContent).toBe('Enter its price in US$.');
    open('AUD');
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'ZZZZ' } });
    expect(screen.queryByText(/is priced in/)).toBeNull();
    expect(screen.getByText('Enter a ticker and a positive AUD entry price')).toBeTruthy();
  });

  it('names no figure in use when a wrong price is typed and there was none', () => {
    open('AUD');
    fireEvent.change(screen.getByLabelText('Entry price'), { target: { value: 'abc' } });
    expect(screen.getByText('Enter a number (decimals allowed) of 0 or more.', { selector: '.text-negative' })).toBeTruthy();
    expect(screen.queryByText(/Results still use/)).toBeNull();
  });
});

describe('SimulationLab position weight', () => {
  it('names the weight as a share of cash and warns when the trade is bigger than the cash', () => {
    render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 100 }] as never} />);
    expect(screen.getByText('Position weight (share of your cash)')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    // default cash 5,000 and trade 2,000: 40.0%
    fireEvent.change(screen.getByLabelText('Trade amount'), { target: { value: '6000' } });
    fireEvent.blur(screen.getByLabelText('Trade amount'));
    // A caution, as drawn, not an alert.
    expect(screen.getByText('Larger than your cash').closest('[role]')?.getAttribute('role')).toBe('status');
    expect(screen.getByText('60 shares · 120.0% of cash')).toBeTruthy();
    // Just over the cash still reads as over it: "100% of cash" is never said beside the notice.
    fireEvent.change(screen.getByLabelText('Trade amount'), { target: { value: '5020' } });
    fireEvent.blur(screen.getByLabelText('Trade amount'));
    expect(screen.getByText('Larger than your cash')).toBeTruthy();
    expect(screen.getByText('50.2 shares · 100.4% of cash')).toBeTruthy();
  });
});
