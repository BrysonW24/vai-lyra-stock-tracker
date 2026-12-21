// @vitest-environment jsdom
/** Solo: a plain form logs a trade without chat, on the REAL local store (only the quote fetch is stubbed). */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalTradeLogs } from '@/lib/local-trades';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    configurable: true,
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price: 100 }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fill(symbol: string, shares: string, price: string) {
  fireEvent.change(screen.getByPlaceholderText('e.g. NVDA'), { target: { value: symbol } });
  fireEvent.change(screen.getByPlaceholderText('e.g. 10'), { target: { value: shares } });
  fireEvent.change(screen.getByPlaceholderText('e.g. 120.50'), { target: { value: price } });
}
const submit = () => fireEvent.click(screen.getByText('Log trade'));

describe('LogTradeForm', () => {
  it('logs a buy into the local holdings', async () => {
    const onLogged = vi.fn();
    render(<LogTradeForm onLogged={onLogged} />);
    fill('nvda', '10', '120.5');
    submit();
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(loadLocalHoldings().find((h) => h.symbol === 'NVDA')?.quantity).toBe(10);
    expect(screen.getByRole('status').textContent).toContain('Logged');
  });

  it('writes each missing field beside that field', () => {
    render(<LogTradeForm />);
    fill('', '0', '');
    submit();
    const shares = screen.getByPlaceholderText('e.g. 10');
    expect(shares.getAttribute('aria-invalid')).toBe('true');
    const id = shares.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)!.textContent).toContain('shares');
    expect(screen.getByPlaceholderText('e.g. NVDA').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByPlaceholderText('e.g. 120.50').getAttribute('aria-invalid')).toBe('true');
  });

  it('refuses an oversell beside the shares field, and a never-held sale beside the ticker', async () => {
    render(<LogTradeForm />);
    fill('NVDA', '10', '100');
    submit();
    await waitFor(() => expect(loadLocalTradeLogs()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Sold' }));
    fill('NVDA', '50', '100');
    submit();
    await waitFor(() => expect(screen.getByPlaceholderText('e.g. 10').getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(screen.getByPlaceholderText('e.g. 10').getAttribute('aria-describedby')!)!.textContent).toContain('hold 10');
    expect(loadLocalTradeLogs()).toHaveLength(1);

    fill('AAPL', '1', '100');
    submit();
    await waitFor(() => expect(screen.getByPlaceholderText('e.g. NVDA').getAttribute('aria-invalid')).toBe('true'));
    expect(loadLocalTradeLogs()).toHaveLength(1);
  });

  it('previews a signed direction and the ticker currency only for plain, valid numbers', () => {
    render(<LogTradeForm />);
    fill('BHP.AX', '1e3', '55');
    expect(screen.queryByText(/Cash out/)).toBeNull();
    fill('BHP.AX', '0.5', '55');
    expect(screen.getByText(/Cash out/).textContent).toContain('A$27.50');
    fireEvent.click(screen.getByRole('button', { name: 'Sold' }));
    expect(screen.getByText(/Cash in/).textContent).toContain('A$27.50');
    expect(loadLocalTradeLogs()).toHaveLength(0);
  });

  it('keeps the button a 44px target on a phone', () => {
    // The kit's wide Action: min-h-11, which tailwind.config pins to 44px (not 11 x 4px of a 15px root).
    render(<LogTradeForm />);
    expect(screen.getByText('Log trade').className.split(/\s+/)).toContain('min-h-11');
  });
});
