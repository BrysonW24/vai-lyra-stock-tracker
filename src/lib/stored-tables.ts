import { createClient } from '@supabase/supabase-js';
import contract from '../../contracts/market-events.json';
import { env } from '@/lib/env';

/** One stored table shown on the Stored data page: what it holds, who wrote it, and its newest rows. */
export interface StoredTableSpec {
  table: 'market_events' | 'event_risks' | 'fundamental_snapshots' | 'valuation_metrics';
  title: string;
  about: string;
  source: string;
  /** Column that says when a row was written or read. */
  readAt: string;
  rowProvenance?: boolean;
  sourceLabel?: string;
  columns: { key: string; label: string; /** Plain words for a stored code; an unknown code shows as it is. */ words?: Record<string, string> }[];
}

export const STORED_TABLES: StoredTableSpec[] = [
  {
    table: 'market_events',
    rowProvenance: true,
    title: 'Market events',
    about: 'Big one-day moves of indexes, themes and names, names that closed well under their recent high, and dates coming up. Measured says which each row is.',
    source: "Lyra's market-events job, from stored prices and the events calendar",
    readAt: 'detected_at',
    columns: [
      { key: 'session_date', label: 'Session' },
      { key: 'subject', label: 'What moved' },
      { key: 'region', label: 'Region' },
      { key: 'direction', label: 'Direction' },
      // A drawdown's figure is the fall from a high, not the day's move, so every row says which it is.
      { key: 'kind', label: 'Measured', words: {
        index_move: 'One day',
        theme_move: 'One day',
        name_move: 'One day',
        drawdown: `Below ${contract.names.drawdown_window_sessions}-session high`,
        scheduled: 'Coming date',
      } },
      { key: 'move_pct', label: 'Move %' },
    ],
  },
  {
    table: 'event_risks',
    rowProvenance: true,
    sourceLabel: 'Source feed',
    title: 'Event risks',
    about: 'How close a name is to a scheduled event, worked out by rule (elevated, moderate or low).',
    source: "Lyra's event-risk job, from the events calendar",
    readAt: 'computed_at',
    columns: [
      { key: 'symbol', label: 'Name' },
      { key: 'risk_date', label: 'Day' },
      { key: 'event_risk', label: 'Risk' },
    ],
  },
  {
    table: 'fundamental_snapshots',
    rowProvenance: true,
    title: 'Fundamentals snapshots',
    about: 'Company size, growth and margins as last stored. Money figures are in US dollars (market cap in billions, the rest in millions).',
    source: "Lyra's fundamentals job",
    readAt: 'snapshot_date',
    columns: [
      { key: 'symbol', label: 'Name' },
      { key: 'company_name', label: 'Company' },
      { key: 'market_cap', label: 'Market cap (US$ bn)' },
      { key: 'revenue_growth_yoy', label: 'Revenue growth %' },
      { key: 'gross_margin', label: 'Gross margin %' },
    ],
  },
  {
    table: 'valuation_metrics',
    rowProvenance: true,
    sourceLabel: 'Source feed',
    title: 'Valuation figures',
    about: 'Ratios worked out from the fundamentals by rule, with a rich, fair or cheap flag. Research only.',
    source: "Lyra's valuation job, from the fundamentals snapshots",
    readAt: 'computed_at',
    columns: [
      { key: 'symbol', label: 'Name' },
      { key: 'pe_ratio', label: 'P/E' },
      { key: 'price_to_sales', label: 'Price / sales' },
      { key: 'valuation_flag', label: 'Flag' },
      { key: 'rule_of_40', label: 'Rule of 40' },
    ],
  },
];

export type StoredRow = Record<string, string | number | string[] | null>;
export interface StoredTableData {
  spec: StoredTableSpec;
  rows: StoredRow[];
  /** Newest read time among the rows, ISO, or null when there are none. */
  readAt: string | null;
  /** True when the table could not be read at all (no database, or an error), as distinct from empty. */
  unavailable: boolean;
}

const LIMIT = 15;

export function newestRead(rows: StoredRow[], column: string): string | null {
  let best: string | null = null;
  for (const row of rows) {
    const value = row[column];
    if (typeof value === 'string' && (!best || value > best)) best = value;
  }
  return best;
}

export async function getStoredTables(): Promise<StoredTableData[]> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return STORED_TABLES.map((spec) => ({ spec, rows: [], readAt: null, unavailable: true }));
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  return Promise.all(
    STORED_TABLES.map(async (spec): Promise<StoredTableData> => {
      try {
        const columns = [...new Set([...spec.columns.map((c) => c.key), spec.readAt, ...(spec.rowProvenance ? ['source_name', 'source_url', 'read_at'] : []), ...(spec.table === 'event_risks' ? ['source_event_ids'] : [])])].join(',');
        let { data, error } = await supabase.from(spec.table).select(columns).order(spec.readAt, { ascending: false }).limit(LIMIT);
        if (error && spec.rowProvenance && ['PGRST204', '42703'].includes(error.code) &&
            /source_name|source_url|read_at|source_event_ids/.test(error.message)) {
          ({ data, error } = await supabase.from(spec.table)
            .select([...new Set([...spec.columns.map((c) => c.key), spec.readAt])].join(','))
            .order(spec.readAt, { ascending: false }).limit(LIMIT));
        }
        if (error || !data) return { spec, rows: [], readAt: null, unavailable: true };
        const rows = data as unknown as StoredRow[];
        return { spec, rows, readAt: newestRead(rows, spec.readAt), unavailable: false };
      } catch {
        return { spec, rows: [], readAt: null, unavailable: true };
      }
    }),
  );
}
