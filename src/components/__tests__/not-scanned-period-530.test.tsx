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
  render(<TickerNotScanned symbol="BHP.AX" examples={[]} priceRead={{
    valid: true, name: 'BHP Group', price: 45.2, currency: 'AUD',
    sessionDate: '2026-12-10', source: 'Yahoo Finance',
  }} />);
  // The who row, as on a scored name: the symbol is the heading and the company is under it.
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('BHP.AX');
  expect(screen.getByRole('heading', { level: 1 }).parentElement!.textContent).toBe('BHP.AXBHP Group');
  expect(screen.getByText(/Price only for BHP.AX/)).toBeTruthy();
  expect(screen.queryByText(/We don't cover BHP.AX yet|No market listing found/)).toBeNull();
});

it('says when an undated quote is from in plain words, on both price cards', () => {
  const quote = { valid: true, name: 'BHP Group', price: 45.2, currency: 'AUD', asOf: '2026-12-24T03:10:00Z', source: 'Yahoo Finance' };
  const card = render(<NotScannedPrice symbol="BHP.AX" initial={quote} />).container.textContent ?? '';
  cleanup();
  render(<TickerNotScanned symbol="BHP.AX" examples={[]} priceRead={quote} />);
  const page = screen.getByTestId('ticker-price').textContent ?? '';
  for (const text of [card, page]) {
    expect(text).toMatch(/Market price at 24 Dec/);
    expect(text).not.toMatch(/timestamp/i);
  }
});
