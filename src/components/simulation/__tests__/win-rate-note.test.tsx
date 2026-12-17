// @vitest-environment jsdom
/** Row 433 (V4-063): the lab says its numbers are an example, and flags an assumed win rate above the measured one. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MEASURED_WIN_RATE_PCT, SimulationLab } from '@/components/simulation/SimulationLab';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

describe('Simulation lab honesty', () => {
  it('says the starting numbers are an example and flags the default 55% assumption', () => {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
    render(<SimulationLab signals={demoDashboardData.signals} portfolio={demoDashboardData.portfolio} />);
    expect(screen.getByText('Example numbers')).toBeTruthy();
    expect(screen.getByText('Change them to your own.')).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(new RegExp(`55% is your assumption.*near ${MEASURED_WIN_RATE_PCT}%`));
    const input = screen.getByDisplayValue('55') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '45' } });
    fireEvent.blur(input);
    expect(screen.queryByRole('note')).toBeNull();
  });
});
