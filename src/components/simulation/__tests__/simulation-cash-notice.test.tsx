// @vitest-environment jsdom
/** "Larger than your cash" names Available cash, which sits behind More: the notice's action opens it. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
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

describe('the "Larger than your cash" notice', () => {
  it('opens More and puts the reader in Available cash', async () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Available cash', '500');
    type('Trade amount (USD)', '1000');
    type('Entry price (USD)', '50');
    type('Stop loss (%)', '10');
    type('Target profit (%)', '20');
    expect(screen.getByText('Larger than your cash')).toBeTruthy();
    expect(document.getElementById('simulation-more')?.className).toBe('hidden');

    const action = screen.getByRole('button', { name: 'Change Available cash' });
    expect(action.className).toMatch(/min-h-(11|\[44px\])/);
    fireEvent.click(action);
    expect(document.getElementById('simulation-more')?.className).not.toContain('hidden');
    expect(screen.getByRole('button', { name: 'Less' }).getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Available cash')));
  });

  it('is not there when the trade fits the cash', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    type('Available cash', '5000');
    type('Trade amount (USD)', '1000');
    type('Entry price (USD)', '50');
    expect(screen.queryByText('Larger than your cash')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change Available cash' })).toBeNull();
  });
});
