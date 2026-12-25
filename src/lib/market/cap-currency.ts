import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * A saved market cap is only US dollars when something says so. The nightly fundamentals job once saved Finnhub's
 * figure as dollars whatever its currency, so Taiwan Semiconductor read as US$53,550 billion, and ASML's euros read as
 * US$482 billion, which looks right and is about 6% low.
 *
 * The job now writes the currency Finnhub named at the end of the row's source name (`market_cap_source` in
 * workers/fundamentals_worker/main.py) and keeps the figure only in US dollars. A row saved before that has no such
 * words, so its currency is looked up in the weekly reference list. On 26 December 2026 that list was missing 43 of the
 * 99 scanned names, large US companies among them, so those show no market cap until the job has read them again.
 *
 * Finnhub's label is not always the currency of its figure: some companies it labels HKD already hold US dollars. So a
 * figure is never converted by the label, and the reason given is that the currency is not certain, never which it is.
 */
const NAMED = /, market value in ([A-Z]{3})$/;

/** The nightly job runs at 22:05 UTC, Monday to Friday: 9:05am in Sydney the next day, 8:05am in winter. */
const UNTIL_NEXT_READ = 'Market cap is left out until the next nightly read (Tuesday to Saturday mornings, Sydney time), because its currency is not certain.';

export interface CapRow {
  symbol?: unknown;
  market_cap?: unknown;
  source_name?: unknown;
}

export interface CheckedCap<T> {
  /** The saved figure, in billions of US dollars, or null when it cannot be shown as dollars. */
  marketCap: T | null;
  /** One sentence saying why the figure is left out; null when nothing was left out. */
  note: string | null;
  /** The source's own name, without the currency words. */
  sourceName: string | null;
}

/** A row's source name without the currency words. */
export function plainSourceName(name: unknown): string | null {
  return typeof name === 'string' && name.trim() ? name.trim().replace(NAMED, '') : null;
}

const namedCurrency = (row: CapRow): string | null => (typeof row.source_name === 'string' ? NAMED.exec(row.source_name.trim())?.[1] ?? null : null);
const hasCap = (row: CapRow): boolean => row.market_cap !== null && row.market_cap !== undefined && row.market_cap !== '';
const symbolOf = (row: CapRow): string => (typeof row.symbol === 'string' ? row.symbol.toUpperCase() : '');

export function checkedCap<R extends CapRow>(row: R, listed: Record<string, string> = {}): CheckedCap<NonNullable<R['market_cap']>> {
  const sourceName = plainSourceName(row.source_name);
  const currency = namedCurrency(row) ?? listed[symbolOf(row)] ?? null;
  if (currency === 'USD') return { marketCap: (row.market_cap ?? null) as NonNullable<R['market_cap']> | null, note: null, sourceName };
  if (currency) return { marketCap: null, note: 'Market cap is left out because its currency is not certain.', sourceName };
  return { marketCap: null, note: hasCap(row) ? UNTIL_NEXT_READ : null, sourceName };
}

/** The weekly list's currency for the rows that do not name their own. Empty when nothing needs asking or it cannot be read. */
export async function listedCurrencies(db: Pick<SupabaseClient, 'from'>, rows: readonly CapRow[]): Promise<Record<string, string>> {
  const symbols = [...new Set(rows.filter((row) => hasCap(row) && !namedCurrency(row)).map(symbolOf).filter(Boolean))];
  if (symbols.length === 0) return {};
  try {
    const { data, error } = await db.from('reference_stocks').select('symbol,currency').in('symbol', symbols);
    if (error || !data) return {};
    const found: Record<string, string> = {};
    for (const row of data as Array<{ symbol: string; currency: string | null }>) {
      if (row.currency) found[row.symbol.toUpperCase()] = row.currency.toUpperCase();
    }
    return found;
  } catch {
    return {};
  }
}
