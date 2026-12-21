// @vitest-environment jsdom
/**
 * "Larger than your cash", as drawn: a caution with one line. Cash is one of the four boxes on top, so the
 * reader is never sent behind More to fix it. When the plan cannot be worked out because the price or the
 * amount (both behind More) is missing, the empty card opens More at that box.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

const type = (label: string, next: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value: next } });
  fireEvent.blur(input);
};

describe('the "Larger than your cash" notice', () => {
  it('is a one-line caution, with Cash in view rather than behind More', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Cash', '500');
    type('Trade amount', '1000');
    type('Entry price', '50');
    const notice = screen.getByText('Larger than your cash').closest('[role]');
    expect(notice?.getAttribute('role')).toBe('status');
    expect(notice?.className).toContain('bg-accent-tint');
    // The kit keeps a sentence's last word off a line of its own with a no-break space: read spaces as spaces.
    expect(notice?.textContent?.replace(/\s+/g, ' ')).toContain('This trade needs money you have not entered.');
    // One line: the weight over 100% is in the Position size row.
    expect(notice?.textContent).not.toContain('100%');
    expect(document.getElementById('simulation-more')?.contains(screen.getByLabelText('Cash'))).toBe(false);
  });

  it('is not there when the trade fits the cash', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Cash', '5000');
    type('Trade amount', '1000');
    type('Entry price', '50');
    expect(screen.queryByText('Larger than your cash')).toBeNull();
  });
});

describe('the plan before it can be worked out', () => {
  it('opens More at Entry price when there is no price', async () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    expect(screen.getByText(/Enter a ticker and a positive USD entry price/)).toBeTruthy();
    expect(document.getElementById('simulation-more')?.className).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Change Entry price' }));
    expect(screen.getByRole('button', { name: 'Less' }).getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Entry price')));
  });

  it('opens More at Trade amount when the amount is 0', async () => {
    render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 100 }] as never} />);
    type('Trade amount', '0');
    expect(screen.getByText('Enter a trade amount above 0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change Trade amount' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Trade amount')));
  });
});
