// @vitest-environment jsdom
/** Every filing and quote on this screen is an example, and the screen has to say so first. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

it('draws each filing as explore-filings.html does: a short title, the company and its group, the form as a tag, the row opening the filing', () => {
  // An accession is 18 digits in the address: 0000006951-26-000001 is 000000695126000001.
  const url = (i: number) => `https://www.sec.gov/Archives/edgar/data/6951/00000069512600000${i}/amat-${i}.htm`;
  const rows = [
    { form: '10-K', covers: 'Annual report' },
    { form: '8-K', covers: 'Current report: director or officer change, shareholder vote' },
    { form: '6-K', covers: 'Report from a foreign issuer' },
  ].map((row, i) => ({ ...row, symbol: 'AMAT', name: 'Applied Materials', filed: '2026-12-11', url: url(i), readAt: '2026-12-12T01:00:00Z' }));
  // The second filing has a checked summary stored, so its row opens that in Lyra.
  const summarised = ['0000006951-26-000001'];
  render(<FilingsView live={{ rows, read: 1, pending: 0, unavailable: false }} groups={{ AMAT: 'Semiconductors' }} summarised={summarised} />);

  const annual = screen.getByRole('link', { name: /^Annual report/ });
  expect(within(annual).getByText('AMAT · Applied Materials · Semiconductors')).toBeTruthy();
  expect(within(annual).getByText('10-K')).toBeTruthy();
  expect(annual.getAttribute('href')).toBe(url(0));
  expect(annual.getAttribute('target')).toBe('_blank');

  const officer = screen.getByRole('link', { name: /^Director or officer change, vote/ });
  expect(officer.getAttribute('href')).toBe('/filings/0000006951-26-000001');
  expect(officer.getAttribute('target')).toBeNull();

  expect(screen.getByRole('link', { name: /^Foreign issuer report/ }).getAttribute('href')).toBe(url(2));
  // The render has one row of chips: no chip for each form.
  expect(screen.queryByRole('button', { name: '10-K' })).toBeNull();
  expect(screen.queryByRole('group', { name: 'Filing type' })).toBeNull();
});

it('switches between results, annual filings and names in the account', () => {
  const rows = [
    { symbol: 'AMD', form: '8-K', covers: 'Current report: results of operations' },
    { symbol: 'MSFT', form: '10-Q', covers: 'Quarterly report' },
    { symbol: 'TSM', form: '20-F', covers: 'Annual report (foreign issuer)' },
  ].map((row, i) => ({
    ...row, name: row.symbol, filed: '2026-12-11', readAt: '2026-12-12T01:00:00Z',
    url: `https://www.sec.gov/Archives/edgar/data/2488/file-${i}.htm`,
  }));
  const live = { rows, read: 3, pending: 0, unavailable: false };
  const { rerender } = render(<FilingsView live={live} book={{ mode: 'account', symbols: ['AMD'] }} />);
  const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  choose('Annual');
  expect(screen.getByText('Annual report')).toBeTruthy();
  expect(screen.queryByText('Quarterly report')).toBeNull();
  choose('Results');
  expect(screen.queryByText('Annual report')).toBeNull();
  expect(screen.getByText('Quarterly report')).toBeTruthy();
  expect(screen.getByRole('link', { name: /^Results/ })).toBeTruthy();
  choose('Your names');
  expect(screen.queryByText('Quarterly report')).toBeNull();
  expect(screen.getByRole('link', { name: /^Results/ }).getAttribute('href')).toBe(rows[0].url);
  rerender(<FilingsView live={live} book={{ mode: 'none' }} />);
  expect(screen.queryByRole('button', { name: 'Your names' })).toBeNull();
  expect(screen.getByText('Annual report')).toBeTruthy();
});

const filing = (i: number) => ({
  symbol: 'AMD', name: 'AMD', form: '8-K', filed: '2026-12-11', covers: `Current report: item ${i}`,
  url: `https://www.sec.gov/Archives/edgar/data/2488/many-${i}.htm`, readAt: '2026-12-12T01:00:00Z',
});

it('counts in a card with "Newest first", and says when more companies are still being read', () => {
  const rows = [filing(1)];
  const { unmount } = render(<FilingsView live={{ rows, read: 63, pending: 36, unavailable: false }} />);
  const card = screen.getByRole('status');
  expect(card.className).toContain('terminal-panel');
  expect(card.textContent).toContain('Filed in the last 30 days');
  expect(card.textContent).toContain('Newest first');
  expect(card.textContent).not.toMatch(/checked/);
  expect(screen.getByText('36 more companies are still being read from SEC.')).toBeTruthy();
  unmount();
  render(<FilingsView live={{ rows, read: 99, pending: 0, unavailable: false }} />);
  expect(screen.queryByText(/still being read/)).toBeNull();
});

it('headlines the real number of filings, not the shortened list, and says how many are shown', () => {
  const rows = [filing(1), filing(2)];
  render(<FilingsView live={{ rows, total: 87, read: 99, pending: 0, unavailable: false }} />);
  const figure = screen.getByRole('status');
  expect(figure.textContent).toContain('87');
  expect(figure.textContent).toContain('Newest 2 shown');
});

it('groups filings under a weekday, shows the newest fifteen with Show older, and ends on the source line with the time of the read', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ ...filing(i), filed: i < 3 ? '2026-12-11' : '2026-12-10' }));
  render(<FilingsView live={{ rows, read: 99, pending: 0, unavailable: false }} read="5:35pm, 13 Dec" />);
  expect(screen.getByRole('heading', { name: 'Friday 11 Dec' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Thursday 10 Dec' })).toBeTruthy();
  expect(screen.queryByText('Item 19')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
  expect(screen.getByText('Item 19')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  expect(screen.getByText(/Filings: SEC EDGAR, read 5:35pm, 13 Dec/)).toBeTruthy();
  // The earnings-call line has left the page: its name no longer promises transcripts.
  expect(screen.queryByText(/Earnings-call passages/)).toBeNull();
});

it('says the page did not load and offers Try again when SEC cannot be read, with nothing in its place', () => {
  render(<FilingsView live={{ rows: [], read: 0, pending: 0, unavailable: true }} />);
  expect(screen.getByText('This page did not load.')).toBeTruthy();
  expect(screen.getByText('Nothing is shown rather than something out of date.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText(/Filings: SEC EDGAR, no earlier read kept/)).toBeTruthy();
});
