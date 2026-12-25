// @vitest-environment jsdom
/** Stored data shows no figure it does not hold, and names whose figures it shows. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

import { StoredDataView } from '@/components/data/StoredDataView';
import { STORED_TABLES, type StoredTableData } from '@/lib/stored-tables';

afterEach(cleanup);
const [events, risks, fundamentals, valuation] = STORED_TABLES;
const empty = (spec: StoredTableData['spec']): StoredTableData => ({ spec, rows: [], readAt: null, unavailable: false });
const event = (extra: Record<string, unknown>) => ({ session_date: '2026-12-11', subject: 'NAMEA', region: 'US', direction: 'up', kind: 'name_move', move_pct: 2, detected_at: '2026-12-11T01:00:00Z', ...extra });

describe('Market events', () => {
  it('shows a dash, not 0%, for a coming date, which has no move stored', () => {
    const tables = [{ spec: events!, rows: [event({ subject: 'NAMEB', kind: 'scheduled', move_pct: null, session_date: '2027-01-20' })], readAt: null, unavailable: false }, empty(risks!), empty(fundamentals!), empty(valuation!)];
    const { container } = render(<StoredDataView tables={tables} zone="UTC" />);
    expect(container.textContent).not.toContain('0%');
    expect(container.querySelector('li button .font-mono')?.textContent).toBe('-');
  });

  it('names the newest day something happened, never a coming date stored under a future day', () => {
    const tables = [{ spec: events!, rows: [event({}), event({ subject: 'NAMEB', kind: 'scheduled', move_pct: null, session_date: '2027-01-20' })], readAt: null, unavailable: false }, empty(risks!), empty(fundamentals!), empty(valuation!)];
    const { container } = render(<StoredDataView tables={tables} zone="UTC" />);
    const card = container.querySelector('section.terminal-panel')!;
    expect(card.textContent).toContain('11 Dec');
    expect(card.textContent).not.toContain('20 Jan');
  });
});

describe('Fundamentals', () => {
  const row = (symbol: string, source_name: string | null) => ({ symbol, company_name: `${symbol} Inc`, market_cap: 100, snapshot_date: '2026-12-11', source_name });

  it('names on the view whose figures the rows are', () => {
    const tables = [{ spec: fundamentals!, rows: [row('AAA', 'Source B'), row('BBB', 'Source A'), row('CCC', 'Source B')], readAt: null, unavailable: false }];
    const { container } = render(<StoredDataView tables={tables} zone="UTC" />);
    expect(container.textContent).toContain(`${fundamentals!.source} · From Source A, Source B`);
  });

  it('makes up no source when the rows hold none', () => {
    const tables = [{ spec: fundamentals!, rows: [row('AAA', null)], readAt: null, unavailable: false }];
    const { container } = render(<StoredDataView tables={tables} zone="UTC" />);
    expect(container.textContent).not.toContain('· From');
  });
});
