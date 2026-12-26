import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { saveRefused } from '@/lib/api/save-refused';
import { lookupMarketQuote } from '@/lib/market/quote';
import { isTickerSymbol } from '@/lib/recent-tickers';
import { normaliseSymbol, tradeCurrency } from '@/lib/symbols';

/**
 * Ensures a stock ticker exists in the `stock_tickers` table, using the service client to bypass RLS.
 * It first checks if the symbol exists via the service client.
 * If not, it fetches quote metadata from Yahoo Finance and inserts a new ticker record.
 * `refused`: Lyra will never take this name, so asking again cannot help. Not set when a read or a lookup only failed.
 */
export async function ensureTickerExists(
  symbol: string,
): Promise<{ ok: true; symbol: string } | { ok: false; error: string; refused?: true }> {
  const admin = createSupabaseServiceClient();
  if (!admin) {
    return { ok: false, error: 'Supabase service client is not configured (demo mode fallback active).' };
  }

  const cleanedSymbol = normaliseSymbol(symbol);
  if (!cleanedSymbol) {
    return { ok: false, error: 'Ticker symbol cannot be empty.', refused: true };
  }

  // 1. Check if the ticker already exists
  const { data: existing, error: findError } = await admin
    .from('stock_tickers')
    .select('symbol')
    .eq('symbol', cleanedSymbol)
    .maybeSingle();

  if (findError) {
    return { ok: false, error: saveRefused(findError, 'ticker.find', `Lyra could not look up ${cleanedSymbol}, try again.`) };
  }
  if (existing?.symbol) {
    return { ok: true, symbol: cleanedSymbol };
  }

  // 2. Fetch market quote from Yahoo Finance to validate ticker and retrieve company information
  const quote = await lookupMarketQuote(cleanedSymbol);
  
  if (!quote.valid) {
    return { ok: false, error: quote.error || `Could not find market data for "${cleanedSymbol}". Please enter a valid stock symbol.`, ...(quote.notFound || quote.retired || !isTickerSymbol(cleanedSymbol) ? { refused: true as const } : {}) };
  }

  // 3. Upsert ticker into database using service-role client
  const resolvedSymbol = quote.symbol.toUpperCase();
  if (resolvedSymbol !== cleanedSymbol) {
    // "CBA" resolved to "CBA.AX", which may already be registered (and scanned) - leave it be.
    const { data: resolvedRow } = await admin.from('stock_tickers').select('symbol').eq('symbol', resolvedSymbol).maybeSingle();
    if (resolvedRow?.symbol) return { ok: true, symbol: resolvedSymbol };
  }
  const { error: insertError } = await admin.from('stock_tickers').upsert(
    {
      symbol: resolvedSymbol,
      provider_symbol: quote.symbol,
      company_name: quote.name || resolvedSymbol,
      exchange: quote.exchange || 'Unknown',
      // The quote's own code, else its listing; a name Lyra cannot place is saved with no currency rather than as dollars.
      currency: tradeCurrency(resolvedSymbol, quote.currency) === 'unknown' ? null : tradeCurrency(resolvedSymbol, quote.currency),
      country: resolvedSymbol.endsWith('.AX') ? 'AU' : 'US',
      category: 'user_logged',
      is_active: true,
      scan_enabled: false, // Don't scan hourly by default to conserve backend resources
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'symbol' }
  );

  if (insertError) {
    return { ok: false, error: saveRefused(insertError, 'ticker.add', `Lyra could not add ${resolvedSymbol} to its list of stocks, try again.`) };
  }

  return { ok: true, symbol: resolvedSymbol };
}
