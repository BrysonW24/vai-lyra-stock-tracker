// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { NotScannedPrice } from '@/components/NotScannedPrice';
import { TickerNotScanned } from '@/components/TickerNotScanned';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

it('shows the dated close without a score or invented read time', () => {
  render(<NotScannedPrice symbol="BHP.AX" initial={{
    valid: true, name: 'BHP Group', price: 45.2, currency: 'AUD',
    sessionDate: '2026-12-10', source: 'Yahoo Finance',
  }} />);
  const text = screen.getByTestId('not-scanned-price').textContent ?? '';
  expect(text).toContain('BHP Group (BHP.AX) is A$45.20');
  expect(text).toContain('Exchange close');
  expect(text).toContain('10 Dec');
  expect(text).toContain('no score, RSI or chart');
  expect(text).not.toContain('read 11 Dec');
});

it('reports a missing price without a figure or period', () => {
  render(<NotScannedPrice symbol="BHP.AX" initial={{ valid: false }} />);
  const text = screen.getByTestId('not-scanned-price').textContent ?? '';
  expect(text).toContain('price could not be read just now');
  expect(text).not.toContain('Exchange close');
  expect(text).not.toContain('Source:');
});

it('names the priced company without a contradictory unsupported heading', () => {
  render(<TickerNotScanned symbol="BHP.AX" scannedCount={9} examples={[]} priceRead={{
    valid: true, name: 'BHP Group', price: 45.2, currency: 'AUD',
    sessionDate: '2026-12-10', source: 'Yahoo Finance',
  }} />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('BHP Group (BHP.AX)');
  expect(screen.getByText(/Price only for BHP.AX/)).toBeTruthy();
  expect(screen.queryByText(/We don't cover BHP.AX yet/)).toBeNull();
});
