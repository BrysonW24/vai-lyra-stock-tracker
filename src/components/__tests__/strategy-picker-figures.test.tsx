// @vitest-environment jsdom
/** No invented win rate in the strategy picker (audit v3 D38): the 67% was hand-written, the measured rate is about 50%. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StrategyPicker } from '@/components/onboarding/StrategyPicker';

afterEach(cleanup);

describe('StrategyPicker figures', () => {
  it('shows no win rate, return or drawdown figure for the oversold-recovery preset', () => {
    const { container } = render(<StrategyPicker value={{ strategyId: 'momentum-recovery', overrides: {} }} onChange={() => {}} />);
    fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/67%/);
    expect(text).not.toMatch(/4\.8%/);
    expect(text).not.toMatch(/-8\.5%/);
    expect(text).not.toMatch(/\d+% win/);
    expect(text.toLowerCase()).toContain('win rate not measured yet');
  });
});

describe('StrategyPicker distance from the low (audit V4-092)', () => {
  it('reads the preset 12 as 12%, never 1200%', () => {
    const { container } = render(<StrategyPicker value={{ strategyId: 'momentum-recovery', overrides: {} }} onChange={() => {}} />);
    fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
    const text = container.textContent ?? '';
    expect(text).toContain('within 12% of low');
    expect(text).toContain('within 12% of its recent low');
    expect(text).not.toMatch(/1200%/);
    expect((screen.getByLabelText('How close to its recent low, percent') as HTMLInputElement).value).toBe('12');
  });

  it('saves a typed 8 as the percent 8, the unit the strategy uses', () => {
    const onChange = vi.fn();
    render(<StrategyPicker value={{ strategyId: 'momentum-recovery', overrides: {} }} onChange={onChange} />);
    fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
    const box = screen.getByLabelText('How close to its recent low, percent') as HTMLInputElement;
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '8' } });
    fireEvent.blur(box);
    const last = onChange.mock.calls.at(-1)?.[0] as { overrides: { distanceFromLowMax?: number } };
    expect(last.overrides.distanceFromLowMax).toBe(8);
  });

  it('reads a choice saved before the fix (0.12) as 12%', () => {
    const { container } = render(<StrategyPicker value={{ strategyId: 'momentum-recovery', overrides: { distanceFromLowMax: 0.12 } }} onChange={() => {}} />);
    fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
    expect(container.textContent).toContain('within 12% of low');
  });
});
