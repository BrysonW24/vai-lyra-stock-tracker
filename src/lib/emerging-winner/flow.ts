import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { InsiderRole } from './insider-words';

const trade = z.object({
  date: z.string().date().nullable(),
  side: z.enum(['buy', 'sell']),
  shares: z.number().finite().positive(),
  price_usd: z.number().finite().positive(),
  value_usd: z.number().finite().positive(),
});
/** Who filed, as the form ticks it: an officer (with the title as written), a director, or an owner of more than 10%. */
const role = z.object({
  kind: z.enum(['officer', 'director', 'large owner']),
  title: z.string().trim().min(1).max(120).optional().catch(undefined),
});

const filing = z.object({
  filed: z.string().date(),
  url: z.string().regex(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d+\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.xml$/i),
  read_at: z.string().datetime({ offset: true }).nullable(),
  transactions: z.array(z.unknown()).min(1),
  /** The issuer as SEC lists it. Filings stored before the scan kept it have none. */
  company: z.string().trim().min(1).max(160).optional().catch(undefined),
  /** Filings stored before the scan kept it have none, and a role that does not read is left out: the trade stays. */
  role: role.optional().catch(undefined),
});

type Trade = z.infer<typeof trade> & { symbol: string; filed: string; url: string; readAt: string | null; company?: string; role?: InsiderRole };
export type InsiderFeed =
  | { status: 'empty' | 'unavailable' }
  | { status: 'ready'; scanned: string; covered: number; candidates: number; partial: boolean; trades: Trade[] };

/** Use filing dates for the window. A delayed filing can disclose a much earlier transaction. */
export function buildInsiderFeed(scanned: string, candidates: number, rows: {symbol: string; filings: unknown}[]): InsiderFeed {
  const stamp = new Date(scanned);
  if (!Number.isFinite(stamp.getTime())) return { status: 'unavailable' };
  const end = stamp.toISOString().slice(0, 10);
  stamp.setUTCDate(stamp.getUTCDate() - 29);
  const start = stamp.toISOString().slice(0, 10);
  const trades: Trade[] = [];
  const seen = new Set<string>();
  let covered = 0;
  let partial = false;
  for (const row of rows) {
    if (!Array.isArray(row.filings)) continue;
    covered++;
    for (const raw of row.filings) {
      const parsed = filing.safeParse(raw);
      if (!parsed.success) {
        partial = true;
        continue;
      }
      const doc = parsed.data;
      if (doc.filed < start || doc.filed > end || seen.has(doc.url)) continue;
      seen.add(doc.url);
      for (const item of doc.transactions) {
        const tx = trade.safeParse(item);
        if (!tx.success) {
          partial = true;
          continue;
        }
        trades.push({ ...tx.data, symbol: row.symbol, filed: doc.filed, url: doc.url, readAt: doc.read_at, ...(doc.company ? { company: doc.company } : {}), ...(doc.role ? { role: doc.role } : {}) });
      }
    }
  }
  if (!covered || (partial && !trades.length)) return { status: 'unavailable' };
  trades.sort((a, b) => b.filed.localeCompare(a.filed) || (b.date ?? '').localeCompare(a.date ?? ''));
  return { status: 'ready', scanned, covered, candidates, partial, trades };
}

/** Public scan data under the existing read policy. Do not fetch hundreds of SEC documents on page load. */
export async function readInsiderFeed(): Promise<InsiderFeed> {
  try {
    const db = await createSupabaseServerClient();
    if (!db) return { status: 'empty' };
    const runs = await db.from('emerging_winner_runs').select('id,started_at,candidate_count')
      .order('started_at', { ascending: false }).limit(1);
    if (runs.error) return { status: 'unavailable' };
    const run = runs.data?.[0];
    if (!run) return { status: 'empty' };
    const rows = await db.from('emerging_winner_predictions').select('symbol,filings:payload->insider_filings')
      .eq('run_id', run.id).order('symbol').limit(500);
    if (rows.error || !rows.data) return { status: 'unavailable' };
    return buildInsiderFeed(run.started_at, run.candidate_count, rows.data);
  } catch {
    return { status: 'unavailable' };
  }
}
