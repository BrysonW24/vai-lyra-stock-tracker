/**
 * The events worker's demo IPOs (`_build_demo_ipos` in workers/events_worker/events_provider.py).
 * Some were written to the live `ipos` table and must never be shown as listings. Matched on symbol
 * AND date, and never on a row the Finnhub sync wrote (it always writes category 'pending').
 */
export const DEMO_IPO_KEYS: ReadonlySet<string> = new Set([
  'ARM|2023-09-14',
  'CRWV|2025-03-28',
  'RDDT|2024-03-21',
  'DBRX|2026-09-15',
  'STRP|2026-11-01',
  'CNVA|2026-10-20',
  'CBRS|2026-08-12',
  'DISC|2026-12-05',
  'CHYM|2026-07-30',
  'PLAI|2026-11-18',
  'GENS|2026-09-30',
  'NETS|2026-10-08',
]);

export function isDemoIpoRow(row: { symbol?: string; ipo_date?: string; category?: string | null }): boolean {
  return row.category !== 'pending' && DEMO_IPO_KEYS.has(`${row.symbol}|${row.ipo_date}`);
}
