import { createClient } from '@supabase/supabase-js';
import contract from '../../contracts/market-events.json';
import { env } from '@/lib/env';
import { checkedNotices } from '@/lib/market/ex-dividend-notices';
import { checkedCap, listedInUsd } from '@/lib/market/cap-currency';
import { regionWords, type IndexNames } from '@/lib/stored-subject';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';

/** One stored table shown on the Stored data page: what it holds, who wrote it, and its newest rows. */
export interface StoredTableSpec {
  table: 'market_events' | 'event_risks' | 'fundamental_snapshots' | 'valuation_metrics';
  title: string;
  about: string;
  source: string;
  /** Column that says when a row was written. */
  readAt: string;
  /** What that time is: when Lyra found the move, or when it stored the figures. Never when a source was read. */
  writtenWord: 'Found' | 'Stored';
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
    source: 'Worked out by Lyra from stored prices and the events calendar',
    readAt: 'detected_at',
    writtenWord: 'Found',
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
    source: 'Worked out by Lyra from the events calendar',
    readAt: 'computed_at',
    writtenWord: 'Stored',
    columns: [
      { key: 'symbol', label: 'Name' },
      { key: 'risk_date', label: 'Day' },
      { key: 'event_risk', label: 'Risk' },
    ],
  },
  {
    table: 'fundamental_snapshots',
    rowProvenance: true,
    title: 'Fundamentals',
    about: 'Company size, growth and margins as last stored. Money figures are in US dollars (market cap in billions, the rest in millions).',
    source: 'Company figures as Lyra last stored them',
    readAt: 'snapshot_date',
    writtenWord: 'Stored',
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
    title: 'Valuations',
    about: 'Ratios worked out from the fundamentals by rule, with a rich, fair or cheap flag. Research only.',
    source: 'Worked out by Lyra from the stored fundamentals · Research only',
    readAt: 'computed_at',
    writtenWord: 'Stored',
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

/**
 * The line under the page's name. When there is a database and not one table could be read, the page did
 * not load and says so; Solo has no database, which is not a failure.
 */
export function storedDataSub(tables: StoredTableData[], hasDatabase: boolean): string {
  return hasDatabase && tables.length > 0 && tables.every((table) => table.unavailable) ? 'Could not load' : 'What Lyra keeps, and how fresh';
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
        const read = data as unknown as StoredRow[];
        let rows: StoredRow[] = spec.table === 'market_events' ? await checkedNotices(read) : read;
        if (spec.table === 'fundamental_snapshots') {
          // A market cap is shown as US dollars only when something says it is; the row says why when it is left out.
          const listed = await listedInUsd(supabase, rows);
          rows = rows.map((row) => {
            const cap = checkedCap(row, listed);
            return { ...row, market_cap: cap.marketCap, market_cap_note: cap.note, source_name: cap.sourceName };
          });
        }
        return { spec, rows, readAt: newestRead(rows, spec.readAt), unavailable: false };
      } catch {
        return { spec, rows: [], readAt: null, unavailable: true };
      }
    }),
  );
}

/** A possessive lead-in on the job's own label ("Taiwan's Taiex", "The S&P 500") is not part of the name. */
const bare = (label: string) => label.replace(/^(?:The |[A-Z][A-Za-z ]*'s )/, '');

/** The board writes two markets as letters ("US", "UK"); the page says them in words, as it does a region. */
const marketWords = (market: string) => (/^[A-Z]{2}$/.test(market) ? regionWords(market) : market);

/**
 * Every index a stored market event can be about, by its stored code. The name and market are the world
 * board's, so the Stored data page and the board call an index the same thing. An index the job watches
 * that the board does not list falls back to the job's own label and its session.
 */
export function storedIndexNames(): IndexNames {
  const names: IndexNames = {};
  for (const instrument of WORLD_INSTRUMENTS) {
    if (instrument.kind !== 'index') continue;
    names[instrument.symbol] = { name: instrument.label, market: marketWords(instrument.market) };
  }
  for (const index of contract.indexes) {
    if (!names[index.symbol]) names[index.symbol] = { name: bare(index.label), market: regionWords(index.region) };
  }
  return names;
}
