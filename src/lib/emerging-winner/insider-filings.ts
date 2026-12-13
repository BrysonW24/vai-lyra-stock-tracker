import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readForm4FromSec } from '@/lib/sec/form4';
import type { EmergingWinnerResult } from './types';

export type InsiderFilingsRead =
  | {
      status: 'available';
      filings: NonNullable<EmergingWinnerResult['insider_filings']>;
      /** When the trades were read (ISO): the scan time, or the time SEC EDGAR was read. */
      predictedAt: string;
      /** Where the read came from: the emerging-winners scan, or SEC EDGAR read for this page (row 634). */
      origin?: 'scan' | 'sec';
      /** Filings in the 90-day window that were not read; only known for a SEC read. */
      notRead?: number;
    }
  | { status: 'not-us' }
  | { status: 'unavailable' };

/** The latest stored scan for this symbol, when it kept the filing details. Older payloads lack them. */
async function storedRead(symbol: string): Promise<InsiderFilingsRead | null> {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return null;
    const { data, error } = await client
      .from('emerging_winner_predictions')
      .select('predicted_at,payload')
      .eq('symbol', symbol)
      .order('predicted_at', { ascending: false })
      .limit(1);
    if (error || !data?.[0]) return null;
    const row = data[0] as { predicted_at: string; payload: EmergingWinnerResult };
    if (!Array.isArray(row.payload.insider_filings)) return null;
    return { status: 'available', filings: row.payload.insider_filings, predictedAt: row.predicted_at, origin: 'scan' };
  } catch {
    return null;
  }
}

/**
 * Insider Form 4 trades for a ticker page. The scan's stored read comes first; for any other US name the
 * page reads SEC EDGAR itself (row 634), so the trades are not locked inside the emerging-winners
 * scorecard. A name SEC does not cover says so instead of "unavailable".
 */
export async function getInsiderFilings(symbol: string): Promise<InsiderFilingsRead> {
  const stored = await storedRead(symbol);
  if (stored) return stored;
  const sec = await readForm4FromSec(symbol);
  if (sec.status !== 'available') return sec;
  return { status: 'available', filings: sec.filings, predictedAt: sec.readAt, origin: 'sec', notRead: sec.notRead };
}
