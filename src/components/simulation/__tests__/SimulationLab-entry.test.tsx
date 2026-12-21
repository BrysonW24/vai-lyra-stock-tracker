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
      expect(entry()).toBe('0');
    }
    typeTicker('nvda');
    expect(entry()).toBe('133.33');
  });

  it('asks for the price when the ticker has no close, and shows no results from the old one', () => {
    render(<SimulationLab portfolio={[]} signals={signals} />);
    typeTicker('ZZZZ');
    expect(entry()).toBe('0');
    expect(screen.getByRole('button', { name: 'Change Entry price' })).toBeTruthy();
    expect(screen.queryByText('If it hits the target')).toBeNull();
  });

  it('takes a close only in the currency of the amounts here', () => {
    render(<SimulationLab portfolio={[]} signals={signals} baseCurrency="AUD" />);
    typeTicker('BHP.AX');
    expect(entry()).toBe('45.1');
    typeTicker('NVDA');
    expect(entry()).toBe('0');
    cleanup();
    // None saved: a price cannot be matched to one.
    render(<SimulationLab portfolio={[]} signals={signals} baseCurrency={null} />);
    typeTicker('NVDA');
    expect(entry()).toBe('0');
  });

  it('keeps a typed price while the ticker is the same one', () => {
    render(<SimulationLab portfolio={[]} signals={signals} />);
    fireEvent.change(screen.getByLabelText('Entry price'), { target: { value: '400' } });
    fireEvent.blur(screen.getByLabelText('Entry price'));
    typeTicker('AMD ');
    expect(entry()).toBe('400');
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
