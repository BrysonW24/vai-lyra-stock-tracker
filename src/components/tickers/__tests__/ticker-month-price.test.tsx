// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { TickerMonthPrice } from '../TickerMonthPrice';

afterEach(cleanup);

it('shows the source and opens the table of dated prices in the quoted currency', () => {
  render(<TickerMonthPrice series={{ currency: 'AUD', points: [{ date: '2026-11-13', value: 45 }, { date: '2026-12-11', value: 47 }] }} />);
  expect(screen.getByText(/Yahoo Finance/)).toBeTruthy();
  fireEvent.click(screen.getByText('Show as table'));
  expect(screen.getByRole('columnheader', { name: 'Price (AUD)' })).toBeTruthy();
  expect(screen.getByRole('cell', { name: 'A$47.00' })).toBeTruthy();
});

it('reports unavailable history without drawing a chart', () => {
  render(<TickerMonthPrice />);
  expect(screen.getByText('Daily price history is unavailable here.')).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});
