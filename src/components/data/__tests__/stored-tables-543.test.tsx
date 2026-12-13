// @vitest-environment jsdom
/** Row 543: the four stored tables have a read-only screen with their source and read time. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StoredTables } from '@/components/data/StoredTables';
import { STORED_TABLES, newestRead, type StoredTableData } from '@/lib/stored-tables';

afterEach(cleanup);

describe('row 543', () => {
  it('covers exactly the four tables', () => {
    expect(STORED_TABLES.map((t) => t.table)).toEqual(['market_events', 'event_risks', 'fundamental_snapshots', 'valuation_metrics']);
  });

  it('names the newest read time', () => {
    expect(newestRead([{ a: '2026-12-01T00:00:00Z' }, { a: '2026-12-03T00:00:00Z' }, { a: null }], 'a')).toBe('2026-12-03T00:00:00Z');
    expect(newestRead([], 'a')).toBeNull();
  });

  it('shows rows, an empty state and an unavailable state, each with its source', () => {
    const [events, risks, fundamentals, valuation] = STORED_TABLES;
    const tables: StoredTableData[] = [
      { spec: events, rows: [{ session_date: '2026-12-10', subject: 'Nasdaq 100', region: 'us', direction: 'down', move_pct: -1.8, source_name: 'Exchange fixture', source_url: 'https://example.com/original', detected_at: '2026-12-11T01:00:00Z' }], readAt: '2026-12-11T01:00:00Z', unavailable: false },
      { spec: risks, rows: [], readAt: null, unavailable: false },
      { spec: fundamentals, rows: [], readAt: null, unavailable: true },
      { spec: valuation, rows: [], readAt: null, unavailable: false },
    ];
    const { container } = render(<StoredTables tables={tables} />);
    const text = container.textContent ?? '';
    expect(text).toContain('Nasdaq 100');
    expect(screen.getByRole('link', { name: /Exchange fixture/ }).getAttribute('href')).toBe('https://example.com/original');
    expect(text).toContain('Nothing stored here yet');
    expect(text).toContain('cannot be read just now');
    expect(text.match(/Source:/g)?.length).toBe(5);
    expect(text).toMatch(/Newest row read .* time\./);
  });

  it('shows derived feed provenance and keeps historical rows visible without a source', () => {
    const [, risks, , valuation] = STORED_TABLES;
    const tables: StoredTableData[] = [
      { spec: risks, rows: [
        { symbol: 'NVDA', risk_date: '2026-12-13', event_risk: 'elevated', computed_at: '2026-12-13T01:00:00Z', source_name: 'Finnhub calendar documentation', source_url: 'https://finnhub.io/docs/api/earnings-calendar', read_at: '2026-12-13T00:00:00Z', source_event_ids: ['earnings-NVDA'] },
        { symbol: 'AMD', risk_date: '2026-12-12', event_risk: 'low', computed_at: '2026-12-12T01:00:00Z', source_name: null, source_url: null, read_at: null, source_event_ids: null },
      ], readAt: '2026-12-13T01:00:00Z', unavailable: false },
      { spec: valuation, rows: [{ symbol: 'NVDA', pe_ratio: 20, price_to_sales: 5, valuation_flag: 'fair', rule_of_40: 30, computed_at: '2026-12-13T01:00:00Z', source_name: 'Finnhub documentation', source_url: 'https://finnhub.io/docs/api/company-basic-financials', read_at: '2026-12-13T00:00:00Z' }], readAt: '2026-12-13T01:00:00Z', unavailable: false },
    ];
    const { container } = render(<StoredTables tables={tables} />);
    expect(screen.getAllByRole('columnheader', { name: 'Source feed' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Finnhub calendar documentation/ }).getAttribute('href')).toBe('https://finnhub.io/docs/api/earnings-calendar');
    expect(container.textContent).toContain('Events earnings-NVDA');
    expect(container.textContent).toContain('AMD');
    expect(container.textContent).toContain('Source unspecified');
  });

  it('says whether a market event figure is a one-day move or a fall from a high', () => {
    const [events] = STORED_TABLES;
    const rows = [
      { session_date: '2026-12-10', subject: 'MSFT', kind: 'drawdown', direction: 'down', move_pct: -15.84 },
      { session_date: '2026-12-10', subject: 'NBIS', kind: 'name_move', direction: 'down', move_pct: -9.88 },
    ];
    render(<StoredTables tables={[{ spec: events, rows, readAt: null, unavailable: false }]} />);
    expect(screen.getByRole('columnheader', { name: 'Measured' })).toBeTruthy();
    expect(screen.getByRole('row', { name: /MSFT/ }).textContent).toContain('Below 20-session high');
    expect(screen.getByRole('row', { name: /NBIS/ }).textContent).toContain('One day');
  });
});
