import { NextResponse } from 'next/server';
import { cacheGet, cacheSet } from '@/lib/cache';
import { getDashboardData } from '@/lib/data';

/**
 * How many names Lyra has a score for right now - the same count the ticker page states for a name
 * it does not scan - with the names themselves and the same names by stored category. Null when there
 * is no live read, so a page never prints a sample or a zero.
 */
export const dynamic = 'force-dynamic';

// Anyone can call this and the read behind it is the whole dashboard, so one count serves everyone for
// an hour (the scan is hourly). Only a real count is kept.
const KEY = 'names-scored:with-symbols';
const KEEP_SECONDS = 3600;

interface Scored {
  count: number;
  categories: Record<string, number>;
  symbols: string[];
}

export async function GET() {
  const nothing = () => NextResponse.json({ ok: true, count: null, categories: null, symbols: null });
  try {
    const kept = await cacheGet<Scored>(KEY);
    if (kept) return NextResponse.json({ ok: true, ...kept });
    const data = await getDashboardData();
    if (data.mode !== 'supabase' || data.signals.length === 0) return nothing();
    const categoryOf = new Map(data.tickers.map((ticker) => [ticker.symbol, ticker.category]));
    const categories: Record<string, number> = {};
    for (const { symbol } of data.signals) {
      const category = categoryOf.get(symbol) ?? 'unknown';
      categories[category] = (categories[category] ?? 0) + 1;
    }
    const scored: Scored = { count: data.signals.length, categories, symbols: data.signals.map((signal) => signal.symbol) };
    await cacheSet(KEY, scored, KEEP_SECONDS);
    return NextResponse.json({ ok: true, ...scored });
  } catch {
    return nothing();
  }
}
