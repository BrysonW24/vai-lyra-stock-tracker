// @vitest-environment jsdom
/** Every filing and quote on this screen is an example, and the screen has to say so first. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { FilingsView } from '@/components/filings/FilingsView';
import { listFilings } from '@/lib/filings';

afterEach(cleanup);

it('explains why invented rows are withheld', () => {
  render(<FilingsView />);
  expect(screen.getByRole('note').textContent).toContain('Example data is withheld');
  expect(screen.queryByText(listFilings()[0].whatChanged)).toBeNull();
  expect(screen.queryAllByRole('link')).toHaveLength(0);
});

it('filters the dated filing links without losing the in-progress read or the original filing URL', () => {
  const rows = ['8-K', '10-K'].map((form, i) => ({
    symbol: 'AMD', name: 'AMD', form, filed: '2026-12-11', covers: i ? 'Annual report' : 'Material agreement',
    url: `https://www.sec.gov/Archives/edgar/data/2488/fixture-${i}.htm`, readAt: '2026-12-12T01:00:00Z',
  }));
  render(<FilingsView live={{ rows, read: 1, pending: 2, unavailable: false }} />);
  fireEvent.click(screen.getByRole('button', { name: '8-K' }));
  expect(screen.getByRole('button', { name: '8-K' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText(/Material agreement/)).toBeTruthy();
  expect(screen.queryByText(/Annual report/)).toBeNull();
  expect(document.querySelector('a[data-source-link]')?.getAttribute('href')).toBe(rows[0].url);
  expect(screen.getByText(/2 more companies/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'All' }));
  expect(screen.getByText(/Annual report/)).toBeTruthy();
});

it('switches between results, annual filings and names in the account, clearing any specific form', () => {
  const rows = [
    { symbol: 'AMD', form: '8-K', covers: 'Results of Operations and Financial Condition' },
    { symbol: 'MSFT', form: '10-Q', covers: 'Quarterly report' },
    { symbol: 'TSM', form: '20-F', covers: 'Annual report' },
  ].map((row, i) => ({
    ...row, name: row.symbol, filed: '2026-12-11', readAt: '2026-12-12T01:00:00Z',
    url: `https://www.sec.gov/Archives/edgar/data/2488/file-${i}.htm`,
  }));
  const live = { rows, read: 3, pending: 0, unavailable: false };
  const { rerender } = render(<FilingsView live={live} book={{ mode: 'account', symbols: ['AMD'] }} />);
  const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  choose('10-Q');
  choose('Annual');
  expect(screen.getByText('Annual report')).toBeTruthy();
  expect(screen.queryByText('Quarterly report')).toBeNull();
  choose('Results');
  expect(screen.queryByText('Annual report')).toBeNull();
  expect(screen.getByText('Quarterly report')).toBeTruthy();
  expect(screen.getByText(/Results of Operations/)).toBeTruthy();
  choose('Your names');
  expect(screen.queryByText('Quarterly report')).toBeNull();
  expect(document.querySelector('a[data-source-link]')?.getAttribute('href')).toBe(rows[0].url);
  rerender(<FilingsView live={live} book={{ mode: 'none' }} />);
  expect(screen.queryByRole('button', { name: 'Your names' })).toBeNull();
  expect(screen.getByText('Annual report')).toBeTruthy();
});

const filing = (i: number) => ({
  symbol: 'AMD', name: 'AMD', form: '8-K', filed: '2026-12-11', covers: `Report ${i}`,
  url: `https://www.sec.gov/Archives/edgar/data/2488/many-${i}.htm`, readAt: '2026-12-12T01:00:00Z',
});

it('says how many companies are read so far while the read is unfinished, and a plain count when it is done', () => {
  const rows = [filing(1)];
  const { unmount } = render(<FilingsView live={{ rows, read: 63, pending: 36, unavailable: false }} />);
  expect(screen.getByText(/63 of 99 companies checked so far/)).toBeTruthy();
  unmount();
  render(<FilingsView live={{ rows, read: 99, pending: 0, unavailable: false }} />);
  expect(screen.getByText(/99 companies checked/)).toBeTruthy();
  expect(screen.queryByText(/so far/)).toBeNull();
});

it('headlines the real number of filings, not the shortened list, and says how many are shown', () => {
  const rows = [filing(1), filing(2)];
  render(<FilingsView live={{ rows, total: 87, read: 99, pending: 0, unavailable: false }} />);
  const figure = screen.getByRole('status');
  expect(figure.textContent).toContain('87');
  expect(figure.textContent).toContain('Newest 2 shown');
});
