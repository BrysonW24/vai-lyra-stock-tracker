// @vitest-environment jsdom
/** Row 515 (B7): the Strategy Lab's RSI boxes refuse a figure outside 0-100 or on the wrong side of the other box, and say so. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/strategy-lab', useSearchParams: () => new URLSearchParams() }));

import { StrategyLab } from '@/components/strategy/StrategyLab';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

// The two boxes sit in the sheet that Adjust RSI range opens.
const openRange = () => fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
const low = () => screen.getByLabelText('RSI low') as HTMLInputElement;
const high = () => screen.getByLabelText('RSI high') as HTMLInputElement;

describe('Strategy Lab RSI range', () => {
  it('shows the rule as it is and takes a valid figure as typed', () => {
    render(<StrategyLab signals={demoDashboardData.signals} />);
    openRange();
    expect([low().value, high().value]).toEqual(['30', '50']);
    fireEvent.change(low(), { target: { value: '25' } });
    expect(low().value).toBe('25');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('refuses 150 with a sentence, and keeps the figure in force', () => {
    render(<StrategyLab signals={demoDashboardData.signals} />);
    openRange();
    fireEvent.change(high(), { target: { value: '150' } });
    expect(screen.getByRole('alert').textContent).toMatch(/Highest allowed is 100/);
    fireEvent.blur(high());
    expect(high().value).toBe('50');
  });

  it('refuses a low above the high instead of swapping them', () => {
    render(<StrategyLab signals={demoDashboardData.signals} />);
    openRange();
    fireEvent.change(low(), { target: { value: '60' } });
    fireEvent.blur(low());
    expect(screen.getByRole('alert').textContent).toMatch(/low must be under the high/);
    expect(low().value).toBe('30');
  });

  it('refuses a fractional RSI without applying its integer part', () => {
    render(<StrategyLab signals={demoDashboardData.signals} />);
    openRange();
    fireEvent.change(low(), { target: { value: '25.5' } });
    expect(low().value).toBe('25.5');
    expect(screen.getByRole('alert').textContent).toMatch(/Whole numbers only.*Still using 30/);
    fireEvent.blur(low());
    expect(low().value).toBe('30');
  });
});
