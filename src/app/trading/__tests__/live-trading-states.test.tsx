// @vitest-environment jsdom
/**
 * Live trading while it loads and when it could not be read, as learn-live-trading-v3.html draws them. In
 * both the page says it is switched off: it must never leave a reader wondering whether trading might be on.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TradingError from '@/app/trading/error';
import TradingLoading from '@/app/trading/loading';

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Live trading, not there yet', () => {
  it('says its name and that it is switched off while it loads, with no gate count', () => {
    const { container } = render(<TradingLoading />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Live trading');
    expect(screen.getByText('Switched off')).toBeTruthy();
    expect(screen.getByText('Loading the page').getAttribute('role')).toBe('status');
    expect(container.textContent).not.toMatch(/gates met/);
  });

  it('still says Off first when the page could not be read, and Try again asks for it again', () => {
    const reset = vi.fn();
    render(<TradingError error={new Error('no read')} reset={reset} />);
    expect(screen.getByText('Off')).toBeTruthy();
    expect(screen.getByText('It stays off whatever happens here')).toBeTruthy();
    const alert = screen.getByRole('alert');
    expect(alert.textContent?.replace(/\s+/g, ' ')).toBe('The gate list could not be read just now. Lyra does not place trades.');
    expect(screen.getByText('Off').compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/^Tried/).querySelector('time')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
