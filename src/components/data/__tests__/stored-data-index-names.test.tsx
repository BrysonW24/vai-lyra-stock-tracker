// @vitest-environment jsdom
/**
 * Stored data printed a raw index code ("^TWII") where a name belongs, over "ASIA". A row about an index
 * now leads with its name, says it is an index and where, and the opened row keeps the stored code.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { STORED_TABLES, type StoredTableData } from '@/lib/stored-tables';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));
import { StoredDataView } from '@/components/data/StoredDataView';

afterEach(cleanup);
const [events, risks, fundamentals, valuation] = STORED_TABLES;
// The shape the market events job stores: an index by its Yahoo code, the region by its name.
const row = (extra: Record<string, unknown>) => ({
  session_date: '2026-12-23', region: 'asia', kind: 'index_move', direction: 'down', move_pct: -3.61,
  source_name: 'Yahoo Finance', source_url: 'https://finance.example/x', read_at: '2026-12-24T07:37:00Z', ...extra,
});
const tables = (rows: Record<string, unknown>[]): StoredTableData[] => [
  { spec: events, rows, readAt: '2026-12-24T07:37:00Z', unavailable: false },
  { spec: risks, rows: [], readAt: null, unavailable: false },
  { spec: fundamentals, rows: [], readAt: null, unavailable: false },
  { spec: valuation, rows: [], readAt: null, unavailable: false },
];

describe('Stored data names an index', () => {
  it('leads the row with the index name, never its code, and says Asia in words', () => {
    render(<StoredDataView tables={tables([row({ subject: '^TWII' })])} zone="UTC" />);
    expect(screen.getByRole('button', { name: /Taiex/ })).toBeTruthy();
    expect(screen.getByText('Index · Asia · One day')).toBeTruthy();
    expect(screen.queryByText('^TWII')).toBeNull();
    expect(document.body.textContent).not.toContain('ASIA');
  });

  it('keeps the stored code beside the name once the row is opened', () => {
    render(<StoredDataView tables={tables([row({ subject: '^TWII' })])} zone="UTC" />);
    fireEvent.click(screen.getByRole('button', { name: /Taiex/ }));
    expect(screen.getByText('Taiex (^TWII)')).toBeTruthy();
  });

  it('a scanned company beside it still reads as its ticker, company and industry', () => {
    render(
      <StoredDataView
        tables={tables([row({ subject: '^TWII' }), row({ subject: 'NOW', region: 'us', kind: 'name_move', move_pct: -15.55 })])}
        names={{ NOW: { company: 'Northwind Flow', industry: 'Workflow Software' } }}
        zone="UTC"
      />,
    );
    expect(screen.getByRole('button', { name: /NOW/ })).toBeTruthy();
    expect(screen.getByText('Northwind Flow · Workflow Software')).toBeTruthy();
  });
});
