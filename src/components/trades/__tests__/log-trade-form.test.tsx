// @vitest-environment jsdom
/** Solo: a plain form logs a trade without chat. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const add = vi.hoisted(() => vi.fn());
vi.mock('@/lib/local-trades', () => ({ addLocalTradeLog: add }));

import { LogTradeForm } from '@/components/trades/LogTradeForm';

afterEach(() => {
  cleanup();
  add.mockReset();
});

function fill(symbol: string, shares: string, price: string) {
  fireEvent.change(screen.getByPlaceholderText('NVDA'), { target: { value: symbol } });
  fireEvent.change(screen.getByPlaceholderText('10'), { target: { value: shares } });
  fireEvent.change(screen.getByPlaceholderText('120.50'), { target: { value: price } });
}

describe('LogTradeForm', () => {
  it('logs the typed shares and price through the local log', async () => {
    add.mockResolvedValue({ id: 'local-1' });
    const onLogged = vi.fn();
    render(<LogTradeForm onLogged={onLogged} />);
    fill('nvda', '10', '120.5');
    fireEvent.click(screen.getByText('Log trade'));
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ side: 'buy', symbol: 'NVDA', shares: 10, price: 120.5 }));
    expect(screen.getByRole('status').textContent).toContain('Logged');
  });

  it('refuses a blank or zero entry without calling the store', () => {
    render(<LogTradeForm />);
    fill('NVDA', '0', '120');
    fireEvent.click(screen.getByText('Log trade'));
    expect(add).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('above zero');
  });

  it('says so when the store refuses', async () => {
    add.mockResolvedValue(null);
    render(<LogTradeForm />);
    fill('ZZZZ', '1', '1');
    fireEvent.click(screen.getByText('Log trade'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Could not log'));
  });
});
