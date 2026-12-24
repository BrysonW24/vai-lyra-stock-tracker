// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { NotScannedPrice } from '@/components/NotScannedPrice';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('any company can be opened, priced but not scored (row 530)', () => {
  it('shows the name and the exchange price of a name Lyra does not score, and says there is no score', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ valid: true, price: 45.2, currency: 'AUD', name: 'BHP Group' }))));
    render(<NotScannedPrice symbol="BHP.AX" />);
    await waitFor(() => expect(screen.getByTestId('not-scanned-price').textContent).toContain('BHP Group (BHP.AX) is A$45.20'));
    expect(screen.getByTestId('not-scanned-price').textContent).toContain('does not score BHP.AX');
  });

  it('says so when the price cannot be read, never a made-up figure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ valid: false }))));
    render(<NotScannedPrice symbol="ZZZZ" />);
    await waitFor(() => expect(screen.getByTestId('not-scanned-price').textContent).toContain('could not be read just now'));
  });

  it('stays quiet for a name the account holds: the "You hold this" card speaks instead', () => {
    const { container } = render(<NotScannedPrice symbol="BHP.AX" accountLots={[{ quantity: 1, averagePrice: 40 }]} />);
    expect(container.textContent).toBe('');
  });
});

describe('the server read comes with its source and time (row 530, main)', () => {
  it('shows the price, who it came from and when, with no second read in the browser', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    render(<NotScannedPrice symbol="BHP.AX" initial={{ valid: true, price: 45.2, currency: 'AUD', name: 'BHP Group', asOf: '2026-12-11T04:10:00Z' }} />);
    const text = screen.getByTestId('not-scanned-price').textContent ?? '';
    expect(text).toContain('BHP Group (BHP.AX) is A$45.20');
    expect(text).toContain('Yahoo Finance');
    expect(text).toMatch(/Market price at .*\d{1,2}:\d{2}/);
    expect(text).not.toContain('timestamp');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
