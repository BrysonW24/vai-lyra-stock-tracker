// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { NotScannedPrice } from '@/components/NotScannedPrice';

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
