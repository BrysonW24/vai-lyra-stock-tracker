// @vitest-environment jsdom
/** Audit V4-092: the distance-from-low rule reads 12%, not 1200%. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StrategyPicker, lowDistancePct } from '@/components/onboarding/StrategyPicker';

afterEach(cleanup);

describe('distance from low', () => {
  it('reads a percent as a percent and an old saved fraction as its percent', () => {
    expect(lowDistancePct(12)).toBe(12);
    expect(lowDistancePct(0.12)).toBe(12);
    expect(lowDistancePct(0)).toBe(0);
  });

  it('shows 12% on the card and in the field, never 1200%', () => {
    const { container } = render(<StrategyPicker value={{ strategyId: 'momentum-recovery', overrides: {} }} onChange={() => {}} />);
    fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/1200%/);
    expect(text).toMatch(/within 12% of low/);
    expect(text).toMatch(/within 12% of its recent low/);
  });

  it('stores a typed choice as a percent', () => {
    const calls: [string, number][] = [];
    const { container } = render(
      <StrategyPicker value={{ strategyId: 'momentum-recovery', overrides: {} }} onChange={(next) => calls.push(['v', next.overrides?.distanceFromLowMax as number])} />,
    );
    fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
    const field = [...container.querySelectorAll('input')].find((i) => (i as HTMLInputElement).value === '12') as HTMLInputElement;
    fireEvent.change(field, { target: { value: '8' } });
    fireEvent.blur(field);
    expect(calls.at(-1)?.[1]).toBe(8);
  });
});
