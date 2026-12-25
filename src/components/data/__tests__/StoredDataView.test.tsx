// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { STORED_TABLES, storedIndexNames, type StoredTableData } from '@/lib/stored-tables';

let configured = true;
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured }));
import { StoredDataView } from '@/components/data/StoredDataView';

afterEach(cleanup);
const [events, risks, fundamentals, valuation] = STORED_TABLES;
const move = (i: number, extra: Record<string, unknown> = {}) => ({
  session_date: i < 2 ? '2026-12-11' : '2026-12-10', subject: i === 0 ? 'theme:semiconductors:us' : `NAME${i}`, region: 'us', kind: 'theme_move',
  direction: 'up', move_pct: i === 0 ? 4.24 : -(10 + i), source_name: 'Yahoo Finance', source_url: 'https://finance.example/x', read_at: '2026-12-12T00:00:00Z', ...extra,
});
const live = (n: number): StoredTableData[] => [
  { spec: events, rows: Array.from({ length: n }, (_, i) => move(i)), readAt: '2026-12-12T00:00:00Z', unavailable: false },
  { spec: risks, rows: [], readAt: null, unavailable: false },
  { spec: fundamentals, rows: [], readAt: null, unavailable: false },
  { spec: valuation, rows: [], readAt: null, unavailable: false },
];

describe('Stored data as tabs and rows', () => {
  it('leads with a card above the tables in every state, so the tables stay put when another is picked', () => {
    configured = true;
    const tables = live(3);
    tables[2] = { spec: fundamentals, rows: [], readAt: null, unavailable: true };
    const { container } = render(<StoredDataView tables={tables} zone="UTC" />);
    const tabs = () => container.querySelector('[aria-label="Stored tables"]')!;
    const card = () => container.querySelector('section.terminal-panel')!;
    const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // Rows: the newest day, then the tables, then the day's rows.
    expect(card().textContent).toContain('11 Dec');
    expect(before(card(), tabs())).toBe(true);
    expect(before(tabs(), screen.getByText('Friday 11 Dec'))).toBe(true);
    // Nothing stored: the card says so, once, and is still above the tables.
    fireEvent.click(screen.getByRole('button', { name: 'Valuations' }));
    expect(card().textContent).toContain('None yet');
    expect(card().textContent).toContain('Nothing stored here yet.');
    expect(screen.getAllByText('Nothing stored here yet.')).toHaveLength(1);
    expect(before(card(), tabs())).toBe(true);
    // Not readable: the same.
    fireEvent.click(screen.getByRole('button', { name: 'Fundamentals' }));
    expect(card().textContent).toContain('Not read');
    expect(screen.getAllByText('This table cannot be read just now.')).toHaveLength(1);
    expect(before(card(), tabs())).toBe(true);
  });

  it('orders day headings newest first, rounds opened rows, and says Direction in words', () => {
    configured = true;
    const tables = live(0);
    tables[0] = { spec: events, rows: [
      move(0, { session_date: '2026-12-09', subject: 'NAMEA', direction: 'down', move_pct: -0.001 }),
      move(1, { session_date: '2026-12-11', subject: 'NAMEB', direction: 'up', move_pct: 3.14159 }),
    ], readAt: '2026-12-12T00:00:00Z', unavailable: false };
    tables[3] = { spec: valuation, rows: [{ symbol: 'NVDA', pe_ratio: 30.123456, price_to_sales: 12.98765, rule_of_40: 61.5555, valuation_flag: 'fair', computed_at: '2026-12-11T01:00:00Z' }], readAt: null, unavailable: false };
    const { unmount } = render(<StoredDataView tables={tables} zone="UTC" />);
    const heads = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(heads.indexOf('Friday 11 Dec')).toBeLessThan(heads.indexOf('Wednesday 9 Dec'));
    expect(screen.getByText('0%')).toBeTruthy();
    expect(screen.queryByText('-0%')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /NAMEB/ }));
    expect(screen.getByText('Up')).toBeTruthy();
    expect(screen.getByText('3.14')).toBeTruthy();
    unmount();
    render(<StoredDataView tables={tables} zone="UTC" />);
    fireEvent.click(screen.getByRole('button', { name: 'Valuations' }));
    fireEvent.click(screen.getByRole('button', { name: /NVDA/ }));
    expect(screen.getByText('30.12')).toBeTruthy();
    expect(screen.getByText('12.99')).toBeTruthy();
    expect(screen.getByText('61.56')).toBeTruthy();
  });

  it('names a scanned company and its industry under its ticker, and still says a fall from a high is one', () => {
    configured = true;
    const tables = live(0);
    tables[0] = { spec: events, rows: [
      move(0, { subject: 'TER', kind: 'name_move', move_pct: -19.97 }),
      move(1, { subject: 'MSFT', kind: 'drawdown', move_pct: -15.84 }),
    ], readAt: '2026-12-12T00:00:00Z', unavailable: false };
    tables[2] = { spec: fundamentals, rows: [{ symbol: 'AAPL', company_name: 'Apple', market_cap: 4777.16, snapshot_date: '2026-12-11' }], readAt: null, unavailable: false };
    render(<StoredDataView tables={tables} names={{ TER: { company: 'Teradyne', industry: 'Chip test equipment' }, MSFT: { company: 'Microsoft', industry: 'Software' } }} />);
    expect(screen.getByText('Teradyne · Chip test equipment')).toBeTruthy();
    expect(screen.getByText(/Microsoft · Software · Below \d+-session high/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fundamentals' }));
    expect(screen.getByText('US$4,777.16 bn')).toBeTruthy();
  });

  it('says when Lyra found or stored the newest row, never that it read a source then', () => {
    configured = true;
    const tables = live(1);
    tables[2] = { spec: fundamentals, rows: [{ symbol: 'AAPL', company_name: 'Apple', market_cap: 4777.16, snapshot_date: '2026-12-11' }], readAt: '2026-12-11', unavailable: false };
    tables[3] = { spec: valuation, rows: [{ symbol: 'NVDA', pe_ratio: 30.1, valuation_flag: 'fair', computed_at: '2026-12-11T01:00:00Z' }], readAt: '2026-12-11T01:00:00Z', unavailable: false };
    render(<StoredDataView tables={tables} />);
    const newest = (label: string) => screen.getByRole('region', { name: label }).textContent;
    expect(newest('Newest market event')).toContain('Found ');
    fireEvent.click(screen.getByRole('button', { name: 'Valuations' }));
    expect(newest('Newest valuation')).toContain('Stored ');
    // Only a day is stored for company figures, so no time of day is made up for it.
    fireEvent.click(screen.getByRole('button', { name: 'Fundamentals' }));
    expect(newest('Newest fundamentals snapshot')).toMatch(/11 Dec.*The day Lyra stored it$/);
    expect(document.body.textContent).not.toContain('Read ');
  });

  it('says what each market-event figure measures, and opens to words not codes', () => {
    configured = true;
    const tables = live(0);
    tables[0] = { spec: events, rows: [
      move(0, { subject: 'MSFT', kind: 'drawdown', move_pct: -15.8412 }),
      move(1, { subject: 'theme:semiconductors:us', kind: 'theme_move', move_pct: 4.2399 }),
    ], readAt: '2026-12-12T00:00:00Z', unavailable: false };
    render(<StoredDataView tables={tables} />);
    expect(screen.getByText(/Below \d+-session high/)).toBeTruthy();
    expect(screen.getByText(/Theme · United States · One day/)).toBeTruthy();
    expect(screen.getByText('-15.84%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Semiconductors/ }));
    expect(screen.getByText('United States', { selector: 'p' })).toBeTruthy();
    expect(screen.queryByText(/theme:semiconductors:us/)).toBeNull();
  });

  it('puts a stored time on the reader\'s own day', () => {
    configured = true;
    const tables = live(0);
    tables[3] = { spec: valuation, rows: [{ symbol: 'NVDA', pe_ratio: 30, valuation_flag: 'fair', computed_at: '2026-12-10T22:30:00Z' }], readAt: '2026-12-10T22:30:00Z', unavailable: false };
    const view = (zone: string) => <StoredDataView tables={tables} zone={zone} />;
    const { unmount } = render(view('Australia/Sydney'));
    fireEvent.click(screen.getByRole('button', { name: 'Valuations' }));
    expect(screen.getByRole('heading', { name: 'Friday 11 Dec' })).toBeTruthy();
    unmount();
    render(view('UTC'));
    fireEvent.click(screen.getByRole('button', { name: 'Valuations' }));
    expect(screen.getByRole('heading', { name: 'Thursday 10 Dec' })).toBeTruthy();
  });

  it('reads a stored subject in words with a signed percentage, under its day', () => {
    configured = true;
    render(<StoredDataView tables={live(3)} />);
    expect(screen.getByText('Newest market event')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Friday 11 Dec' })).toBeTruthy();
    expect(screen.getByText('Semiconductors')).toBeTruthy();
    expect(screen.getByText('Theme · United States · One day')).toBeTruthy();
    expect(screen.getByText('+4.24%')).toBeTruthy();
    expect(screen.getByText('-11%')).toBeTruthy();
  });

  it('opens a row to its columns and its source, and loads older rows 10 at a time', () => {
    configured = true;
    render(<StoredDataView tables={live(15)} />);
    fireEvent.click(screen.getByRole('button', { name: /Semiconductors/ }));
    expect(screen.getByRole('link', { name: /Yahoo Finance/ }).getAttribute('href')).toBe('https://finance.example/x');
    expect(screen.queryByText('NAME14')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(screen.getByText('NAME14')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  });

  it('one tab at a time: an empty table says so', () => {
    configured = true;
    render(<StoredDataView tables={live(1)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Event risks' }));
    expect(screen.getByText(/Nothing stored here yet/)).toBeTruthy();
    expect(screen.queryByText('Newest market event')).toBeNull();
  });

  it('says Solo stores no data when there is no database, and a failed read says it did not load', () => {
    const down = live(0).map((t) => ({ ...t, unavailable: true }));
    configured = false;
    const { unmount } = render(<StoredDataView tables={down} />);
    expect(screen.getByText('Solo stores no data.')).toBeTruthy();
    unmount();
    configured = true;
    render(<StoredDataView tables={down} />);
    expect(screen.getByText('This page did not load.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('a market event about an index', () => {
  // As the market-events job stores it: the bare price-feed code as the subject, filed under its session.
  const taiex = { session_date: '2026-12-22', subject: '^TWII', region: 'asia', kind: 'index_move', direction: 'down', move_pct: -3.712,
    detected_at: '2026-12-22T08:10:00Z', source_name: 'Yahoo Finance', source_url: 'https://finance.example/twii', read_at: '2026-12-22T08:10:00Z' };
  const withIndex = (): StoredTableData[] => {
    const tables = live(0);
    tables[0] = { spec: events, rows: [taiex], readAt: '2026-12-22T08:10:00Z', unavailable: false };
    return tables;
  };

  it('names the index and its market, never its code, closed and opened', () => {
    configured = true;
    const { container } = render(<StoredDataView tables={withIndex()} indexes={storedIndexNames()} />);
    expect(screen.getByText('Taiex')).toBeTruthy();
    expect(screen.getByText('Index · Taiwan · One day')).toBeTruthy();
    expect(screen.getByText('-3.71%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Taiex/ }));
    expect(screen.getByText('What moved:').parentElement?.textContent).toBe('What moved: Taiex');
    // Opened, the region is the one the line above gave: the index's market, not the session it is filed under.
    expect(screen.getByText('Region:').parentElement?.textContent).toBe('Region: Taiwan');
    expect(container.textContent).not.toContain('^TWII');
    expect(container.textContent).not.toContain('ASIA');
  });

  it('draws no company logo for an index or a theme', () => {
    configured = true;
    const tables = withIndex();
    tables[0] = { ...tables[0]!, rows: [taiex, move(0)] };
    // A scan list that happens to hold the code must not turn the index into a company.
    const { container } = render(<StoredDataView tables={tables} indexes={storedIndexNames()} names={{ '^TWII': { company: 'Not a company' } }} />);
    // Both rows take the render's tile, and neither a logo.
    expect(container.querySelectorAll('li button > span[aria-hidden] svg')).toHaveLength(2);
    expect(container.querySelectorAll('li img')).toHaveLength(0);
    expect(screen.queryByText(/Not a company/)).toBeNull();
  });
});

describe('an ex-dividend notice whose ticker could not be checked', () => {
  const notice = { subject: 'ex-dividend:KO', kind: 'scheduled', direction: null, move_pct: null };
  const withNotice = (extra: Record<string, unknown>): StoredTableData[] => {
    const tables = live(0);
    tables[0] = { spec: events, rows: [move(2, { ...notice, ...extra })], readAt: '2026-12-12T00:00:00Z', unavailable: false };
    return tables;
  };

  it('says so on its row and again when opened', () => {
    configured = true;
    render(<StoredDataView tables={withNotice({ company_check: 'unread' })} />);
    expect(screen.getByText('United States · Coming date · Company not checked')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /ex-dividend:KO/ }));
    expect(screen.getByText('Lyra could not check that this ticker is still the same company.')).toBeTruthy();
  });

  it('says nothing of it when it was checked', () => {
    configured = true;
    render(<StoredDataView tables={withNotice({})} />);
    expect(screen.queryByText(/not checked/)).toBeNull();
  });
});

describe('the frames with nothing to show', () => {
  const down = () => live(0).map((t) => ({ ...t, unavailable: true }));

  it('ends Solo on its line and the link to How it works', () => {
    configured = false;
    render(<StoredDataView tables={down()} />);
    expect(screen.getByText(/Nothing is shown here until it is real ·/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How it works' })).toBeTruthy();
  });

  it('says where a last good read would show when the page did not load', () => {
    configured = true;
    render(<StoredDataView tables={down()} />);
    expect(screen.getByText(/If a last good read is kept, it shows here with its time ·/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How it works' })).toBeTruthy();
    expect(screen.queryByText('Newest market event')).toBeNull();
  });
});
