import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { EmergingWinnerResult } from './types';

export type InsiderFilingsRead =
  | { status: 'available'; filings: NonNullable<EmergingWinnerResult['insider_filings']>; predictedAt: string }
  | { status: 'unavailable' };

/** Read only the latest prediction for this symbol. Older payloads lack the filing details. */
export async function getInsiderFilings(symbol: string): Promise<InsiderFilingsRead> {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return { status: 'unavailable' };
    const { data, error } = await client
      .from('emerging_winner_predictions')
      .select('predicted_at,payload')
      .eq('symbol', symbol)
      .order('predicted_at', { ascending: false })
      .limit(1);
    if (error || !data?.[0]) return { status: 'unavailable' };
    const row = data[0] as { predicted_at: string; payload: EmergingWinnerResult };
    if (!Array.isArray(row.payload.insider_filings)) return { status: 'unavailable' };
    return { status: 'available', filings: row.payload.insider_filings, predictedAt: row.predicted_at };
  } catch {
    return { status: 'unavailable' };
  }
}
