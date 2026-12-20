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
  });
});
