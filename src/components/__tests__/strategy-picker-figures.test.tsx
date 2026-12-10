// @vitest-environment jsdom
/** No invented win rate in the strategy picker (audit v3 D38): the 67% was hand-written, the measured rate is about 50%. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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
