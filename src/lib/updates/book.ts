/**
 * Whose book an update is ordered by. A signed-in account's holdings and watchlist come from the
 * server (the database is their record); with no account they are the ones kept on this device,
 * read in the browser; a demo deployment's sample book is never treated as the reader's own.
 */
import type { DashboardData } from '@/types/scanner';

export type BriefingBook = { mode: 'account'; symbols: string[] } | { mode: 'device' } | { mode: 'none' };

export function bookFor(data: Pick<DashboardData, 'mode' | 'portfolio' | 'watchlist' | 'unavailable'>): BriefingBook {
  if (data.unavailable || (data.mode === 'supabase' && (!data.portfolio || !data.watchlist))) return { mode: 'none' };
  if (data.mode === 'supabase') {
    const symbols = [...data.portfolio.map((holding) => holding.symbol), ...data.watchlist.map((row) => row.symbol)];
    return { mode: 'account', symbols: [...new Set(symbols.map((symbol) => symbol.toUpperCase()).filter(Boolean))] };
  }
  return data.mode === 'solo' ? { mode: 'device' } : { mode: 'none' };
}
