import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * A saved market cap is only shown as US dollars for a US company whose figure the source marks USD. The nightly fundamentals job once saved Finnhub's
 * figure as dollars whatever its currency, so Taiwan Semiconductor read as US$53,550 billion, and ASML's euros read as
 * US$482 billion, which looks right and is about 6% low.
 *
 * The job now writes the currency and country Finnhub named at the end of the row's source name (`market_cap_source`
 * in workers/fundamentals_worker/main.py) and keeps the figure only under the rule below. A row saved before that has
 * no such words, so both are looked up in the weekly reference list. A figure that came with no currency is saved as
 * "unknown", so its row can say why it is left out; a row with no figure at all has no words and gives no reason. On 26 December 2026 that list was missing 43 of the
 * 99 scanned names, large US companies among them, so those show no market cap until the job has read them again.
 *
 * Finnhub's label is not always the currency of its figure. Some companies it labels HKD already hold US dollars, and
 * some it labels USD hold rupiah or kroner. So a figure is never converted by the label, and the reason given is that
 * the currency is not certain, never which it is.
 */
const NAMED = /, market value in ([A-Z]{3}|unknown), country ([A-Z]{2}|unknown)$/;

/** The one rule: marked USD, and a US company. It leaves out some right figures, which is better than showing a wrong one. */
export const isSurelyUsd = (currency: string | null | undefined, country: string | null | undefined): boolean =>
  currency?.toUpperCase() === 'USD' && country?.toUpperCase() === 'US';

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

/** Whether the row's own words make it surely US dollars; null when it has no such words. */
function namedUsd(row: CapRow): boolean | null {
  const named = typeof row.source_name === 'string' ? NAMED.exec(row.source_name.trim()) : null;
  return named ? isSurelyUsd(named[1], named[2]) : null;
}
const hasCap = (row: CapRow): boolean => row.market_cap !== null && row.market_cap !== undefined && row.market_cap !== '';
const symbolOf = (row: CapRow): string => (typeof row.symbol === 'string' ? row.symbol.toUpperCase() : '');

/** `listed` is what `listedInUsd` found for the rows with no words of their own. */
export function checkedCap<R extends CapRow>(row: R, listed: Record<string, boolean> = {}): CheckedCap<NonNullable<R['market_cap']>> {
  const sourceName = plainSourceName(row.source_name);
  const usd = namedUsd(row) ?? listed[symbolOf(row)] ?? null;
  if (usd) return { marketCap: (row.market_cap ?? null) as NonNullable<R['market_cap']> | null, note: null, sourceName };
  if (usd === false) return { marketCap: null, note: 'Market cap is left out because its currency is not certain.', sourceName };
  return { marketCap: null, note: hasCap(row) ? UNTIL_NEXT_READ : null, sourceName };
}

/**
 * Whether the weekly list makes each row surely US dollars, for the rows with no words of their own. A name the list
 * does not have, or has with no currency, is not in the answer. Empty when nothing needs asking or it cannot be read.
 */
export async function listedInUsd(db: Pick<SupabaseClient, 'from'>, rows: readonly CapRow[]): Promise<Record<string, boolean>> {
  const symbols = [...new Set(rows.filter((row) => hasCap(row) && namedUsd(row) === null).map(symbolOf).filter(Boolean))];
  if (symbols.length === 0) return {};
  try {
    const { data, error } = await db.from('reference_stocks').select('symbol,currency,country').in('symbol', symbols);
    if (error || !data) return {};
    const found: Record<string, boolean> = {};
    for (const row of data as Array<{ symbol: string; currency: string | null; country: string | null }>) {
      if (row.currency) found[row.symbol.toUpperCase()] = isSurelyUsd(row.currency, row.country);
    }
    return found;
  } catch {
    return {};
  }
}
